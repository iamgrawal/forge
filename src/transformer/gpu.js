// Run the final 12 × 8 matrix-vector product. One invocation handles one word.
const shader = `
@group(0) @binding(0) var<storage, read> weights: array<f32>;
@group(0) @binding(1) var<storage, read> state: array<f32>;
@group(0) @binding(2) var<storage, read_write> scores: array<f32>;
@compute @workgroup_size(1)
fn project(@builtin(global_invocation_id) id: vec3<u32>) {
  var total = 0.0;
  let width = arrayLength(&state);
  for (var i = 0u; i < width; i++) {
    total += weights[id.x * width + i] * state[i];
  }
  scores[id.x] = total;
}`;

export async function createProjection(weights) {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) return null;
  const device = await adapter.requestDevice();
  const pipeline = await device.createComputePipelineAsync({
    layout: 'auto', compute: { module: device.createShaderModule({ code: shader }), entryPoint: 'project' },
  });
  const storage = GPUBufferUsage.STORAGE;
  const buffer = (size, usage) => device.createBuffer({ size: size * 4, usage });
  const matrix = buffer(weights.flat().length, storage | GPUBufferUsage.COPY_DST);
  const state = buffer(weights[0].length, storage | GPUBufferUsage.COPY_DST);
  const output = buffer(weights.length, storage | GPUBufferUsage.COPY_SRC);
  const read = buffer(weights.length, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
  device.queue.writeBuffer(matrix, 0, new Float32Array(weights.flat()));
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [matrix, state, output].map((buffer, binding) => ({ binding, resource: { buffer } })),
  });
  return async vector => {
    device.queue.writeBuffer(state, 0, new Float32Array(vector));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(weights.length);
    pass.end();
    encoder.copyBufferToBuffer(output, 0, read, 0, output.size);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const scores = Array.from(new Float32Array(read.getMappedRange()));
    read.unmap();
    return scores;
  };
}
