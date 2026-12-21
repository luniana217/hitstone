import type Phaser from 'phaser';

export const GRID_LINES = 19; // 이미지의 격자 줄 수
export const BOARD_MARGIN = 40; // 판 가장자리에서 첫 줄까지의 거리 (게임 좌표, 판 800px 기준)

// 격자 교차점의 화면 좌표 (gx, gy는 0 ~ GRID_LINES-1)
export function gridPoint(board: Phaser.Geom.Rectangle, gx: number, gy: number) {
  const cell = (board.width - BOARD_MARGIN * 2) / (GRID_LINES - 1);
  return {
    x: board.left + BOARD_MARGIN + gx * cell,
    y: board.top + BOARD_MARGIN + gy * cell,
  };
}