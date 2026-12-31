/** 高度差在這以內視為同一層；坡道上前後車的落差仍算同層，上下層路線則不算。 */
const LEVEL_REACH = 5;

export const isSameLevel = (a: { readonly y: number }, b: { readonly y: number }): boolean => Math.abs(a.y - b.y) < LEVEL_REACH;
