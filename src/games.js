export const games = {
  arena: { name: 'Arena Breakout Infinite', regions: [] },
  albion: { name: 'Albion Online', regions: ['Américas', 'Europa', 'Ásia'] },
};

export function defaultGame(config) {
  return config.game === games.albion.name ? 'albion' : 'arena';
}
