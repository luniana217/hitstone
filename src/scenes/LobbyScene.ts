import Phaser from 'phaser';
import { network } from '../net/Network';
import type { GameConfig } from './GameScene';

const FONT = 'sans-serif';

export default class LobbyScene extends Phaser.Scene {
  private status!: Phaser.GameObjects.Text;
  private busy = false; // 방 만들기/참가 진행 중

  constructor() {
    super('LobbyScene');
  }

  create() {
    this.busy = false;
    const { width, height } = this.scale;
    const cx = width / 2;

    this.add
      .text(cx, 170, '알까기', {
        fontFamily: FONT,
        fontSize: '72px',
        fontStyle: 'bold',
        color: '#f2e6c8',
      })
      .setOrigin(0.5);
    this.add
      .text(cx, 240, '증강 대전', { fontFamily: FONT, fontSize: '26px', color: '#cdbd96' })
      .setOrigin(0.5);

    this.button(cx, 350, 'AI와 대전', () => this.startGame({ mode: 'ai' }));
    this.button(cx, 430, '둘이서 (한 화면)', () => this.startGame({ mode: 'local' }));
    this.button(cx, 510, '온라인: 방 만들기', () => this.createRoom());
    this.button(cx, 590, '온라인: 방 참가', () => this.joinRoom());

    this.status = this.add
      .text(cx, height - 130, '', {
        fontFamily: FONT,
        fontSize: '22px',
        color: '#f2e6c8',
        align: 'center',
      })
      .setOrigin(0.5);

    this.input.keyboard?.on('keydown-ESC', () => this.cancelWaiting());
  }

  private button(x: number, y: number, label: string, onClick: () => void) {
    const bg = this.add
      .rectangle(x, y, 360, 60, 0x2b2b2b)
      .setStrokeStyle(3, 0x6b4a1e)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(x, y, label, {
        fontFamily: FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#f2e6c8',
      })
      .setOrigin(0.5);

    bg.on('pointerover', () => bg.setFillStyle(0x3d3d3d));
    bg.on('pointerout', () => bg.setFillStyle(0x2b2b2b));
    bg.on('pointerdown', () => {
      if (!this.busy) onClick();
    });
  }

  private startGame(cfg: GameConfig) {
    this.scene.start('GameScene', cfg);
  }

  // 상대가 들어오면 서버가 'start'를 보내줌
  private waitForStart() {
    network.onStart((info) => {
      this.startGame({ mode: 'online', myTeam: info.team, seed: info.seed });
    });
  }

  private async createRoom() {
    this.busy = true;
    this.status.setText('서버에 연결하는 중...');
    try {
      await network.connect();
      this.waitForStart();
      const code = await network.createRoom();
      this.status.setText(
        `방 코드: ${code}\n상대에게 코드를 알려주세요. 기다리는 중... (ESC: 취소)`,
      );
    } catch (e) {
      this.fail(e);
    }
  }

  private async joinRoom() {
    const input = window.prompt('방 코드를 입력하세요');
    const code = input?.trim().toUpperCase();
    if (!code) return;

    this.busy = true;
    this.status.setText('서버에 연결하는 중...');
    try {
      await network.connect();
      this.waitForStart();
      await network.joinRoom(code);
      this.status.setText('입장했어요. 곧 시작합니다...');
    } catch (e) {
      this.fail(e);
    }
  }

  private fail(e: unknown) {
    const msg =
      e instanceof Error && e.message !== 'connect_failed'
        ? e.message
        : '서버에 연결할 수 없어요.\n터미널에서 npm run server 를 실행했는지 확인하세요.';
    this.status.setText(msg);
    network.disconnect();
    this.busy = false;
  }

  private cancelWaiting() {
    if (!this.busy) return;
    network.disconnect();
    this.busy = false;
    this.status.setText('');
  }
}