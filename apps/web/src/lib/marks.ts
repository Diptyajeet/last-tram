/** Each player has a colour and also a shape, so nobody depends on seeing colours. The 3D scene uses the same ones. */
export const PLAYER_MARKS = [
  { color: '#ff9a4d', shape: 'circle' }, { color: '#5cc8ff', shape: 'triangle' }, { color: '#c3e35b', shape: 'square' }, { color: '#f59be0', shape: 'diamond' },
] as const
