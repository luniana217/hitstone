import Phaser from 'phaser';
import type { Augment, Tier } from '../augments/types';
import { toCss } from './color';

const FONT = 'sans-serif';

const TIER_COLOR: Record<Tier, number> = {
  silver: 0xb8c4d0,
  gold: 0xf2c14e,
  prismatic: 0xc77dff,
};
const TIER_LABEL: Record<Tier, string> = {
  silver: '실버',
  gold: '골드',
  prismatic: '프리즘',
};

export default class AugmentPicker {
  private scene: Phaser.Scene;
  private objects: Phaser.GameObjects.GameObject[] = [];

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  show(teamLabel: string, choices: Augment[], onPick: (augment: Augment) => void) {
    this.hide();

    const { width, height } = this.scene.scale;
    const cx = width / 2;
    const cy = height / 2;
    const add = this.scene.add;
    const track = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      this.objects.push(o);
      return o;
    };

    // 어두운 배경 + 제목
    track(add.rectangle(cx, cy, width, height, 0x000000, 0.72).setDepth(100));
    track(
      add
        .text(cx, cy - 205, `${teamLabel} 증강 선택`, {
          fontFamily: FONT,
          fontSize: '30px',
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0.5)
        .setDepth(101),
    );

    // 카드
    const cardW = 190;
    const cardH = 270;
    const gap = 24;
    const startX = cx - ((choices.length - 1) * (cardW + gap)) / 2;

    choices.forEach((aug, i) => {
      const x = startX + i * (cardW + gap);

      const bg = track(
        add
          .rectangle(x, cy, cardW, cardH, 0x2b2b2b)
          .setStrokeStyle(4, TIER_COLOR[aug.tier])
          .setDepth(101),
      );
      // 증강 고유 색 띠 (알에 표시되는 고리 색과 같음)
      track(
        add.rectangle(x, cy - cardH / 2 + 7, cardW - 4, 10, aug.color).setDepth(102),
      );
      track(
        add
          .text(x, cy - 92, aug.icon, { fontFamily: FONT, fontSize: '44px' })
          .setOrigin(0.5)
          .setDepth(102),
      );
      track(
        add
          .text(x, cy - 52, TIER_LABEL[aug.tier], {
            fontFamily: FONT,
            fontSize: '14px',
            color: toCss(TIER_COLOR[aug.tier]),
          })
          .setOrigin(0.5)
          .setDepth(102),
      );
      track(
        add
          .text(x, cy - 28, aug.name, {
            fontFamily: FONT,
            fontSize: '26px',
            fontStyle: 'bold',
            color: toCss(aug.color),
          })
          .setOrigin(0.5)
          .setDepth(102),
      );
      track(
        add
          .text(x, cy + 8, aug.description, {
            fontFamily: FONT,
            fontSize: '16px',
            color: '#d8d8d8',
            align: 'center',
            wordWrap: { width: cardW - 32 },
          })
          .setOrigin(0.5, 0)
          .setDepth(102),
      );

      // 직전 클릭이 겹쳐서 잘못 선택되지 않도록 잠깐 뒤에 활성화
      this.scene.time.delayedCall(300, () => {
        if (!bg.active) return;
        bg.setInteractive({ useHandCursor: true });
        bg.on('pointerover', () => bg.setFillStyle(0x3d3d3d));
        bg.on('pointerout', () => bg.setFillStyle(0x2b2b2b));
        bg.once('pointerdown', () => {
          this.hide();
          onPick(aug);
        });
      });
    });
  }

  hide() {
    this.objects.forEach((o) => o.destroy());
    this.objects = [];
  }
}