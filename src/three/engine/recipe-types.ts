/**
 * Procedural PBR surface recipes. Each writes linear albedo, height (metres-ish, 0..1),
 * roughness and metalness for a tile that covers `size` metres. +u runs along the grain.
 * cA/cB/cC are linear colours, k is a free vec4 of parameters.
 */
export interface Recipe {
  size: [number, number]
  res: [number, number]
  glsl: string
  cA?: string; cB?: string; cC?: string
  k?: [number, number, number, number]
  /** Real relief in metres represented by height 0..1. Drives the normal map. */
  relief: number
  seed?: number
}
