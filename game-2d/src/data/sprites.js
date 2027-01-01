/**
 * Pixel-art palettes, character layer definitions, and 16x16 emote icon bitmaps.
 * Characters are composed on a 16x28 native pixel canvas (1:1 density with 16px tiles).
 */

export const SKIN_PALETTES = {
  fair:      { base: '#f7d5ba', shade: '#deb090', highlight: '#ffead8', blush: '#f09595' },
  fair_warm: { base: '#f1c7a6', shade: '#d49d79', highlight: '#fce0c7', blush: '#e88d8d' },
  light:     { base: '#f5d2b3', shade: '#d6a984', highlight: '#ffe8d1', blush: '#ee9a9a' },
  olive:     { base: '#d9a97c', shade: '#b58054', highlight: '#ebc29a', blush: '#d97e7e' },
  tan:       { base: '#c68d63', shade: '#9e6843', highlight: '#dba57d', blush: '#c96f6f' },
  deep:      { base: '#7d4e34', shade: '#59331f', highlight: '#996548', blush: '#9e4e4e' }
};

export const ANIMATION_CLIPS = {
  idle:     { frames: 2, fps: 2.5 },
  walk:     { frames: 4, fps: 8 },
  sit:      { frames: 2, fps: 2 },
  sleep:    { frames: 2, fps: 1.5 },
  cook:     { frames: 2, fps: 5 },
  chat:     { frames: 2, fps: 5 },
  whisper:  { frames: 2, fps: 4 },
  argue:    { frames: 2, fps: 7 },
  flirt:    { frames: 2, fps: 4 },
  hug:      { frames: 2, fps: 3.5 },
  interact: { frames: 2, fps: 4.5 }
};

/**
 * 10x10 pixel bitmaps drawn inside a crisp 16x16 pixel emote bubble.
 * Legend: '.' transparent, '1' primary color, '2' accent/highlight, '3' dark outline
 */
export const EMOTE_ICONS = {
  speech: {
    colors: { '1': '#3b82f6', '2': '#93c5fd', '3': '#1e3a8a' },
    grid: [
      '..........',
      '.33333333.',
      '3111111113',
      '3122122113',
      '3111111113',
      '3122221113',
      '3111111113',
      '.33313333.',
      '...33.....',
      '..........'
    ]
  },
  heart: {
    colors: { '1': '#f43f5e', '2': '#fda4af', '3': '#881337' },
    grid: [
      '..........',
      '.33....33.',
      '3113..3113',
      '3121331113',
      '3121111113',
      '.31111113.',
      '..311113..',
      '...3113...',
      '....33....',
      '..........'
    ]
  },
  anger: {
    colors: { '1': '#ef4444', '2': '#fca5a5', '3': '#7f1d1d' },
    grid: [
      '..........',
      '..3....3..',
      '.313..313.',
      '..313313..',
      '...3223...',
      '..313313..',
      '.313..313.',
      '..3....3..',
      '..........',
      '..........'
    ]
  },
  whisper: {
    colors: { '1': '#a855f7', '2': '#e9d5ff', '3': '#581c87' },
    grid: [
      '..........',
      '..........',
      '..33..33..',
      '.31233123.',
      '.31111113.',
      '..333333..',
      '.31.31.31.',
      '..........',
      '..........',
      '..........'
    ]
  },
  zzz: {
    colors: { '1': '#60a5fa', '2': '#dbeafe', '3': '#1e3a8a' },
    grid: [
      '.....3333.',
      '.....2213.',
      '......313.',
      '.....3122.',
      '.333.3333.',
      '.213......',
      '..33......',
      '.312......',
      '.333......',
      '..........'
    ]
  },
  food: {
    colors: { '1': '#f59e0b', '2': '#fde68a', '3': '#78350f' },
    grid: [
      '....2..2..',
      '...2..2...',
      '..333333..',
      '.31122113.',
      '3111111113',
      '3333333333',
      '.31111113.',
      '..333333..',
      '..........',
      '..........'
    ]
  },
  shock: {
    colors: { '1': '#facc15', '2': '#fef9c3', '3': '#854d0e' },
    grid: [
      '....33....',
      '...3123...',
      '...3123...',
      '...3113...',
      '...3113...',
      '....33....',
      '..........',
      '...3113...',
      '....33....',
      '..........'
    ]
  },
  star: {
    colors: { '1': '#fbbf24', '2': '#fef08a', '3': '#92400e' },
    grid: [
      '....33....',
      '...3123...',
      '3333123333',
      '3111221113',
      '.31111113.',
      '..311113..',
      '.31133113.',
      '.33....33.',
      '..........',
      '..........'
    ]
  }
};
