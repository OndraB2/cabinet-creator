// Optional features, switched by Vite env variables (e.g. in .env.local, which git ignores).

/** Demos supplier: product codes of boards/edging and the cutting-order export. Off with VITE_DEMOS=off. */
export const DEMOS = import.meta.env.VITE_DEMOS !== 'off'
