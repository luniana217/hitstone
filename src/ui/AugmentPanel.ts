import Phaser from 'phaser';
import type { Augment } from '../augments/types';
import { toCss } from './color';

const FONT = 'sans-serif';
const HEADER_H = 52;
const ROW_H = 40;
const PAD = 12;
const DEPTH = 110; // 증강 선택 화면의 어두운 배경(100) 위에 보이도록
const IDLE_STROKE = 0x555555;
const ACTIVE_STROKE = 0xf2c14e;

interface PanelOptions {
  title: string;
  cx: number;
  cy: number;
  width: number;
  height: number;
  tooltip: 'left' | 'right'; // 설명 상자가 패널의 어느 쪽에 뜰지
}

// 판 옆에 붙는 팀 패널: 남은 알 수 + 보유 증강 목록
export default class AugmentPanel {
  private scene: Phaser.Scene;
  private opts: PanelOptions;
  private frame: Phaser.GameObjects.Rectangle;
  private countText: Phaser.GameObjects.Text;
  private emptyText: Phaser.GameObjects.Text;
  private rows: Phaser.GameObjects.GameObject[] = [];
  private tooltip: Phaser.GameObjects.GameObject[] = [];
  private shownCount = 0;

  constructor(scene: Phaser.Scene, opts: PanelOptions) {
    this.scene = scene;
    this.opts = opts;

    const { cx, cy, width, height } = opts;
    const left = cx - width / 2;
    const top = cy - height / 2;

    this.frame = scene.add
      .rectangle(cx, cy, width, height, 0x1f1f1f)
      .setStrokeStyle(3, IDLE_STROKE)
      .setDepth(DEPTH);

    scene.add
      .text(left + PAD, top + 22, opts.title, {
        fontFamily: FONT,
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#f2e6c8',
      })
      .setOrigin(0, 0.5)
      .setDepth(DEPTH + 1);

    this.countText = scene.add
      .text(left + width - PAD, top + 22, '', {
        fontFamily: FONT,
        fontSize: '16px',
        color: '#cdbd96',
      })
      .setOrigin(1, 0.5)
      .setDepth(DEPTH + 1);

    // 머리글 구분선
    scene.add
      .rectangle(cx, top + HEADER_H - 4, width - PAD * 2, 2, 0x444444)
      .setDepth(DEPTH + 1);

    this.emptyText = scene.add
      .text(cx, top + HEADER_H + ROW_H / 2, '증강 없음', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#777777',
      })
      .setOrigin(0.5)
      .setDepth(DEPTH + 1);
  }

  setCount(n: number) {
    this.countText.setText(`${n}개`);
  }

  // 차례인 팀(또는 증강을 고르는 팀)을 강조
  setActive(active: boolean) {
    this.frame.setStrokeStyle(active ? 4 : 3, active ? ACTIVE_STROKE : IDLE_STROKE);
  }

  setAugments(augments: Augment[]) {
    // 증강은 늘어나기만 하므로 개수가 같으면 그대로 둠 (호버 중 깜빡임 방지)
    if (augments.length === this.shownCount) return;

    this.hideTooltip();
    this.rows.forEach((o) => o.destroy());
    this.rows = [];
    this.emptyText.setVisible(augments.length === 0);

    const { cx, cy, width, height } = this.opts;
    const left = cx - width / 2;
    const top = cy - height / 2;
    const rowW = width - PAD * 2;
    const add = this.scene.add;

    augments.forEach((a, i) => {
      const y = top + HEADER_H + ROW_H * i + ROW_H / 2;

      const bg = add
        .rectangle(cx, y, rowW, ROW_H - 4, 0x2b2b2b)
        .setDepth(DEPTH + 1)
        .setInteractive();
      const bar = add
        .rectangle(left + PAD + 2, y, 4, ROW_H - 4, a.color)
        .setDepth(DEPTH + 2);
      const icon = add
        .text(left + PAD + 22, y, a.icon, { fontFamily: FONT, fontSize: '20px' })
        .setOrigin(0.5)
        .setDepth(DEPTH + 2);
      const name = add
        .text(left + PAD + 40, y, a.name, {
          fontFamily: FONT,
          fontSize: '16px',
          fontStyle: 'bold',
          color: toCss(a.color),
        })
        .setOrigin(0, 0.5)
        .setDepth(DEPTH + 2);
      this.rows.push(bg, bar, icon, name);

      bg.on('pointerover', () => {
        bg.setFillStyle(0x3a3a3a);
        this.showTooltip(a, y);
      });
      bg.on('pointerout', () => {
        bg.setFillStyle(0x2b2b2b);
        this.hideTooltip();
      });

      // 새로 들어온 증강은 한 번 반짝임
      if (i >= this.shownCount) {
        const flash = add.rectangle(cx, y, rowW, ROW_H - 4, a.color, 0.6).setDepth(DEPTH + 3);
        this.scene.tweens.add({
          targets: flash,
          alpha: 0,
          duration: 700,
          onComplete: () => flash.destroy(),
        });
      }
    });

    this.shownCount = augments.length;
  }

  // 증강 줄에 마우스를 올리면 설명 상자 표시
  private showTooltip(a: Augment, rowY: number) {
    this.hideTooltip();

    const add = this.scene.add;
    const { cx, width } = this.opts;
    const w = 230;
    const x =
      this.opts.tooltip === 'right' ? cx + width / 2 + 10 : cx - width / 2 - 10 - w;

    const name = add
      .text(0, 0, `${a.icon} ${a.name}`, {
        fontFamily: FONT,
        fontSize: '17px',
        fontStyle: 'bold',
        color: toCss(a.color),
      })
      .setOrigin(0, 0)
      .setDepth(201);
    const desc = add
      .text(0, 0, a.description, {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#d8d8d8',
        wordWrap: { width: w - 24 },
      })
      .setOrigin(0, 0)
      .setDepth(201);

    // 글자 크기를 잰 뒤 상자 크기와 위치를 정함
    const h = 12 + name.height + 6 + desc.height + 12;
    const y = Phaser.Math.Clamp(rowY - ROW_H / 2, 10, this.scene.scale.height - h - 10);
    name.setPosition(x + 12, y + 12);
    desc.setPosition(x + 12, y + 12 + name.height + 6);

    const box = add
      .rectangle(x, y, w, h, 0x111111, 0.96)
      .setOrigin(0, 0)
      .setStrokeStyle(2, a.color)
      .setDepth(200);

    this.tooltip.push(box, name, desc);
  }

  private hideTooltip() {
    this.tooltip.forEach((o) => o.destroy());
    this.tooltip = [];
  }
}