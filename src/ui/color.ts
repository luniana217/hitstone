// 0xRRGGBB 숫자 -> '#rrggbb' 문자열 (텍스트 색상용)
export const toCss = (color: number) => `#${color.toString(16).padStart(6, '0')}`;