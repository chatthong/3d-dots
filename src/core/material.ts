/**
 * What a surface does with the light that falls on it. Real reflectance, as in 3D software:
 * a matte part (Lambert) and an optional shiny part (GGX microfacet, the model most renderers use).
 */
export interface Material {
  /** How much light the matte part sends back, 0 (black) to 1 (white). Default 0.9. */
  albedo?: number
  /** Strength of the shiny part, 0 (none, the default) to 1. This is the reflectance at a square look. */
  specular?: number
  /** How rough the shiny part is, 0.05 (a sharp highlight) to 1 (a broad sheen). Default 0.4. */
  roughness?: number
  /**
   * Light the surface gives off by itself, whatever the scene's lights do: a screen that is switched
   * on, a status lamp. 1 fills the dot's cell. Default 0. (It shows as a bright surface; to make it
   * light the things round it too, put a lamp there as well.)
   */
  emission?: number
  /**
   * The colour of this shape's dots, as a CSS colour (OKLCH, for example "oklch(0.86 0.17 95)").
   * A colour is only the dots' colour: it never changes the light. Unset means the screen's ink.
   */
  color?: string
}

export const DEFAULT_MATERIAL: Required<Omit<Material, "color">> & { color?: string } = {
  albedo: 0.9,
  specular: 0,
  roughness: 0.4,
  emission: 0,
}

export function resolveMaterial(m: Material | null | undefined): Required<Omit<Material, "color">> & { color?: string } {
  return {
    albedo: m?.albedo ?? DEFAULT_MATERIAL.albedo,
    specular: m?.specular ?? DEFAULT_MATERIAL.specular,
    roughness: Math.max(0.02, m?.roughness ?? DEFAULT_MATERIAL.roughness),
    emission: Math.max(0, m?.emission ?? DEFAULT_MATERIAL.emission),
    color: m?.color,
  }
}
