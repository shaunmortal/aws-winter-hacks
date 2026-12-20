// Map z points away from the gate. In the 3D world that is -z, with y up.
import { BoxGeometry, InstancedMesh, Object3D, PlaneGeometry } from './vendor/three.js'

/** Many copies of one shape in a single draw call. Items are in map metres. */
export const copies = (geometry, material, items) => {
  const mesh = new InstancedMesh(geometry, material, items.length)
  const helper = new Object3D()
  items.forEach(({ x, y = 0, z, turn = 0, scale = [1, 1, 1] }, i) => {
    helper.position.set(x, y, -z)
    helper.rotation.set(0, turn, 0)
    helper.scale.set(...scale)
    helper.updateMatrix()
    mesh.setMatrixAt(i, helper.matrix)
  })
  return mesh
}

/** A box that stands on the floor instead of being centred on it. */
export const standing = (width, height, depth) =>
  new BoxGeometry(width, height, depth).translate(0, height / 2, 0)

/** A piece of floor whose texture repeats every `tile` metres instead of being stretched. */
export const tiled = (width, depth, tile) => {
  const geometry = new PlaneGeometry(width, depth).rotateX(-Math.PI / 2)
  const { uv } = geometry.attributes
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, (uv.getX(i) * width) / tile, (uv.getY(i) * depth) / tile)
  }
  return geometry
}
