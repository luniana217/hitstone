import Phaser from 'phaser';
import Stone, { STONE_RADIUS, opponentOf, type Team } from '../objects/Stone';
import { gridPoint } from '../objects/board';
import AugmentManager from '../augments/AugmentManager';
import type { Shot, TurnResult } from '../augments/types';
import AugmentPicker from '../ui/AugmentPicker';
import AugmentPanel from '../ui/AugmentPanel';
import { toCss } from '../ui/color';
import AiPlayer, { AI_LEVELS, type AiLevelName } from '../ai/AiPlayer';

const BOARD_SIZE = 800;
const MAX_DRAG = 120; // 최대로 당길 수 있는 거리(px)
const MAX_SPEED = 36; // 최대 세기로 쐈을 때의 속도
const SPEED_LIMIT = 40; // 속도 상한. 알 지름(40px) 이상이면 알을 뚫고 지나갈 수 있음
const DEAD_ZONE = 10; // 이보다 조금 당기면 발사 취소

const STOP_SPEED = 0.5; // 이 속도 미만이면 멈춘 것으로 간주
const SHOT_GRACE_MS = 150; // 발사 직후 잠깐은 멈춤 판정을 하지 않음

const AUGMENT_EVERY_TURNS = 4; // 이 턴 수마다 증강 선택
const AUGMENT_CHOICES = 3; // 한 번에 보여줄 증강 수

// ---- AI 설정 ----
const VS_AI = true; // false면 같은 화면에서 둘이 번갈아 하는 2인 모드
const AI_TEAM: Team = 'white'; // AI가 맡는 팀
const AI_LEVEL: AiLevelName = 'normal'; // 'easy' | 'normal' | 'hard'
const AI_THINK_MS = 700; // 차례가 오고 조준을 시작하기까지 시간
const AI_AIM_MS = 600; // 조준 화살표를 보여주는 시간
const AI_PICK_MS = 900; // 증강을 고르는 데 걸리는 시간

const PANEL_W = 168;
const PANEL_H = 380; // 증강 8개까지 표시
const PANEL_GAP = 16; // 판과 패널 사이 간격

const OUTLINE = 0x2a1d0a;
const TEAM_NAME: Record<Team, string> = { black: '검은 알', white: '흰 알' };

type Phase = 'aim' | 'moving' | 'augment' | 'gameover';

// 증강이 요청한 "밀기/끌기" 효과 (다음 프레임에 적용)
interface PushRequest {
  x: number;
  y: number;
  radius: number;
  force: number;
  team?: Team;
}

export default class GameScene extends Phaser.Scene {
  private stones: Stone[] = [];
  private dragging: Stone | null = null;
  private dragPos = new Phaser.Math.Vector2();
  private aim!: Phaser.GameObjects.Graphics;

  private turn: Team = 'black';
  private phase: Phase = 'aim';
  private shotAt = 0;
  private turnCount = 0;
  private board = new Phaser.Geom.Rectangle();

  private augments!: AugmentManager;
  private picker!: AugmentPicker;
  private pickQueue: Team[] = [];
  private picking: Team | null = null; // 지금 증강을 고르는 팀

  private pushQueue: PushRequest[] = [];
  private knockedOut: Record<Team, number> = { black: 0, white: 0 }; // 이번 턴에 낙판한 알 수

  private ai!: AiPlayer;

  private turnText!: Phaser.GameObjects.Text;
  private blackPanel!: AugmentPanel;
  private whitePanel!: AugmentPanel;

  constructor() {
    super('GameScene');
  }

  preload() {
    // 지금 쓰는 이미지 불러오기 방식 그대로 유지하세요 (import 방식이면 'board.png' 대신 boardUrl)
    this.load.image('board-img', 'board.png');
  }

  create() {
    // scene.restart() 때도 create()가 다시 호출되므로 상태를 여기서 초기화
    this.stones = [];
    this.dragging = null;
    this.turn = 'black';
    this.phase = 'aim';
    this.turnCount = 0;
    this.pickQueue = [];
    this.picking = null;
    this.pushQueue = [];
    this.knockedOut = { black: 0, white: 0 };

    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2;
    this.board.setTo(cx - BOARD_SIZE / 2, cy - BOARD_SIZE / 2, BOARD_SIZE, BOARD_SIZE);

    // 바둑판
    this.add
      .image(this.board.centerX, this.board.centerY, 'board-img')
      .setDisplaySize(BOARD_SIZE, BOARD_SIZE);

    // 알 텍스처
    this.makeStoneTexture('stone-black', 0x1a1a1a, 0x000000);
    this.makeStoneTexture('stone-white', 0xf2efe6, 0x9d9886);
    // 왕 알 텍스처 (장기알의 왕: 8각형 + 王)
    this.makeKingTexture('stone-king-black', 0x1a1a1a, 0x40c057);
    this.makeKingTexture('stone-king-white', 0xf2efe6, 0xe03131);

    // 양쪽에 5개씩, 격자 교차점에 배치 (검정은 아래쪽 줄, 흰색은 위쪽 줄)
    for (const gx of [3, 6, 9, 12, 15]) {
      const b = gridPoint(this.board, gx, 15);
      const w = gridPoint(this.board, gx, 3);
      this.stones.push(new Stone(this, b.x, b.y, 'black'));
      this.stones.push(new Stone(this, w.x, w.y, 'white'));
    }

    // 조준 표시 (알보다 위에 그려지도록 알 생성 후에 만듦)
    this.aim = this.add.graphics();

    // HUD: 상단 차례 표시 + 양옆 팀 패널
    this.turnText = this.add
      .text(cx, 20, '', {
        fontFamily: 'sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#f2e6c8',
      })
      .setOrigin(0.5);

    this.blackPanel = new AugmentPanel(this, {
      title: this.isAi('black') ? '● 검은 알 · AI' : '● 검은 알',
      cx: this.board.left - PANEL_GAP - PANEL_W / 2,
      cy,
      width: PANEL_W,
      height: PANEL_H,
      tooltip: 'right',
    });
    this.whitePanel = new AugmentPanel(this, {
      title: this.isAi('white') ? '○ 흰 알 · AI' : '○ 흰 알',
      cx: this.board.right + PANEL_GAP + PANEL_W / 2,
      cy,
      width: PANEL_W,
      height: PANEL_H,
      tooltip: 'left',
    });

    // 증강 시스템
    this.augments = new AugmentManager({
      scene: this,
      board: this.board,
      stonesOf: (team) => this.stones.filter((s) => s.team === team),
      popup: (x, y, text, color) => this.popup(x, y, text, color),
      turnCount: () => this.turnCount,
      pushAway: (x, y, radius, force, team) => this.pushAway(x, y, radius, force, team),
      spawnStone: (team, x, y) => {
        const s = new Stone(this, x, y, team);
        this.stones.push(s);
        this.updateHud(); // 남은 알 수 갱신
        return s;
      },
    });
    this.picker = new AugmentPicker(this);
    this.ai = new AiPlayer(AI_LEVELS[AI_LEVEL]);

    this.setupInput();

    // 알끼리 부딪히는 순간을 증강에 알려줌
    this.matter.world.on('collisionstart', this.onCollisionStart);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.endDrag());

    this.startAugmentPhase(); // 게임 시작 시 첫 증강 선택
    this.updateHud();
  }

  private isAi(team: Team) {
    return VS_AI && team === AI_TEAM;
  }

  // ---------- 입력 ----------

  private setupInput() {
    // 내 차례의 알을 누르면 드래그 시작. 이후 move/up은 window에서 받는다.
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.phase !== 'aim' || this.dragging || this.isAi(this.turn)) return;

      const stone = this.stones.find(
        (s) =>
          s.team === this.turn &&
          Phaser.Math.Distance.Between(s.x, s.y, p.x, p.y) <= Math.max(s.radius, 16),
      );
      if (!stone) return;

      this.dragging = stone;
      this.dragPos.set(p.x, p.y);

      window.addEventListener('pointermove', this.onWindowMove);
      window.addEventListener('pointerup', this.onWindowUp);
      window.addEventListener('pointercancel', this.endDrag);
    });
  }

  // 브라우저 좌표 -> 게임 좌표 (캔버스 밖에서도 계산 가능)
  private toGameCoords(e: PointerEvent) {
    const rect = this.game.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (this.scale.width / rect.width),
      y: (e.clientY - rect.top) * (this.scale.height / rect.height),
    };
  }

  private onWindowMove = (e: PointerEvent) => {
    const { x, y } = this.toGameCoords(e);
    this.dragPos.set(x, y);
  };

  private onWindowUp = (e: PointerEvent) => {
    const stone = this.dragging;
    if (stone) {
      this.onWindowMove(e); // 놓은 위치로 한 번 더 갱신
      const { angle, dist, power } = this.getDrag(stone);

      if (dist >= DEAD_ZONE) {
        this.launch(stone, angle + Math.PI, power); // 당긴 반대 방향으로 발사
      }
    }
    this.endDrag();
  };

  private endDrag = () => {
    window.removeEventListener('pointermove', this.onWindowMove);
    window.removeEventListener('pointerup', this.onWindowUp);
    window.removeEventListener('pointercancel', this.endDrag);
    this.dragging = null;
  };

  // ---------- 발사 (사람과 AI가 같이 사용) ----------

  // angle: 알이 날아갈 방향(라디안), power: 0~1
  private launch(stone: Stone, angle: number, power: number) {
    // 보유 증강이 발사 속도를 수정할 수 있음
    const shot: Shot = { speed: power * MAX_SPEED };
    this.augments.applyShot(stone, shot);
    shot.speed = Math.min(shot.speed, SPEED_LIMIT);
    stone.setVelocity(Math.cos(angle) * shot.speed, Math.sin(angle) * shot.speed);

    // 발사 성공 -> 굴러가는 단계로
    this.phase = 'moving';
    this.shotAt = this.time.now;
    this.knockedOut = { black: 0, white: 0 };
    this.refreshHighlight();
    this.updateHud();
  }

  // ---------- 증강 효과: 충돌 / 밀기 ----------

  // 서로 다른 팀의 알이 부딪히는 순간 (굴러가는 중에만)
  private onCollisionStart = (event: {
    pairs: Array<{ bodyA: MatterJS.BodyType; bodyB: MatterJS.BodyType }>;
  }) => {
    if (this.phase !== 'moving') return;

    const objOf = (b: MatterJS.BodyType) =>
      (b as unknown as { gameObject?: unknown }).gameObject;

    for (const pair of event.pairs) {
      const a = objOf(pair.bodyA);
      const b = objOf(pair.bodyB);
      if (a instanceof Stone && b instanceof Stone) this.augments.collision(a, b);
    }
  };

  // 증강이 요청한 밀기/끌기를 대기열에 넣고 범위 효과를 보여줌
  private pushAway(x: number, y: number, radius: number, force: number, team?: Team) {
    this.pushQueue.push({ x, y, radius, force, team });

    const ring = this.add.circle(x, y, 10).setStrokeStyle(4, 0xffe066, 0.9).setDepth(40);
    this.tweens.add({
      targets: ring,
      scale: radius / 10,
      alpha: 0,
      duration: 350,
      onComplete: () => ring.destroy(),
    });
  }

  // 물리 엔진이 한 프레임 돈 뒤에 힘을 적용 (엔진 안에서 바로 주면 사라지기 때문)
  private flushPushes(): boolean {
    if (this.pushQueue.length === 0) return false;

    for (const p of this.pushQueue) {
      for (const s of this.stones) {
        if (p.team && s.team !== p.team) continue;
        const dx = s.x - p.x;
        const dy = s.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 1 || d > p.radius) continue;

        const f = p.force * (1 - d / p.radius); // 가까울수록 강하게
        s.applyForce(new Phaser.Math.Vector2((dx / d) * f, (dy / d) * f));
      }
    }
    this.pushQueue = [];
    return true;
  }

  // ---------- 게임 흐름 ----------

  update() {
    this.drawAim();

    if (this.phase === 'moving') {
      this.checkKnockouts(); // 증강이 힘을 대기열에 넣을 수 있음
      // 힘을 준 알이 움직이기 시작할 때까지 "멈췄다" 판정을 잠깐 미룸
      if (this.flushPushes()) this.shotAt = this.time.now;
      this.checkSettled();
    }
  }

  // 중심이 판 밖으로 나간 알은 탈락
  private checkKnockouts() {
    for (const s of [...this.stones]) {
      if (!this.board.contains(s.x, s.y)) this.knockOut(s);
    }
  }

  private knockOut(stone: Stone) {
    // 증강이 낙판을 막았으면(부활 등) 그대로 종료
    if (this.augments.interceptKnockout(stone)) return;

    this.knockedOut[stone.team]++;
    this.stones = this.stones.filter((s) => s !== stone);

    stone.setCollidesWith(0); // 더 이상 다른 알과 충돌하지 않음
    stone.setFrictionAir(0.1); // 떨어지는 느낌으로 서서히 감속
    this.tweens.add({
      targets: stone,
      alpha: 0,
      duration: 400,
      onComplete: () => stone.destroy(),
    });

    this.updateHud();
  }

  // 모든 알이 멈췄는지 확인
  private checkSettled() {
    if (this.time.now - this.shotAt < SHOT_GRACE_MS) return;

    let allStill = true;
    for (const s of this.stones) {
      const body = s.body as MatterJS.BodyType;
      if (body.speed < STOP_SPEED) {
        // 아주 느린 알은 완전히 정지시켜서 끝없이 기어가는 것을 방지
        s.setVelocity(0, 0);
        s.setAngularVelocity(0);
      } else {
        allStill = false;
      }
    }

    if (allStill) this.endTurn();
  }

  private endTurn() {
    const black = this.countOf('black');
    const white = this.countOf('white');

    if (black === 0 || white === 0) {
      this.gameOver(black, white);
      return;
    }

    // 연쇄 같은 증강이 한 번 더 치게 해주는지 확인
    const shooter = this.turn;
    const result: TurnResult = { enemyKnockouts: this.knockedOut[opponentOf(shooter)] };
    const again = this.augments.wantsExtraTurn(shooter, result);

    this.turnCount++;
    if (again) {
      this.popup(
        this.scale.width / 2,
        this.board.top + 30,
        `${TEAM_NAME[shooter]} 한 번 더!`,
        0xffe066,
      );
    } else {
      this.turn = opponentOf(shooter);
    }

    // N턴마다 증강 선택
    if (this.turnCount % AUGMENT_EVERY_TURNS === 0) {
      this.startAugmentPhase();
      return;
    }

    this.enterAim();
  }

  // 조준 단계 시작. AI 차례면 AI가 알아서 침
  private enterAim() {
    this.phase = 'aim';
    this.augments.turnStart(this.turn); // 성장 같은 "턴 시작" 증강
    this.refreshHighlight();
    this.updateHud();
    if (this.isAi(this.turn)) this.startAiTurn();
  }

  // ---------- AI 차례 ----------

  private startAiTurn() {
    this.time.delayedCall(AI_THINK_MS, () => {
      if (this.phase !== 'aim' || !this.isAi(this.turn)) return;

      const shot = this.ai.chooseShot(this.turn, {
        stones: this.stones,
        board: this.board,
        maxSpeed: MAX_SPEED,
      });
      if (!shot) return;

      // 사람이 조준할 때와 같은 화살표로 잠깐 보여준 뒤 발사
      this.dragging = shot.stone;
      const pull = shot.power * MAX_DRAG;
      this.dragPos.set(
        shot.stone.x - Math.cos(shot.angle) * pull,
        shot.stone.y - Math.sin(shot.angle) * pull,
      );

      this.time.delayedCall(AI_AIM_MS, () => {
        this.dragging = null;
        if (this.phase !== 'aim') return;
        this.launch(shot.stone, shot.angle, shot.power);
      });
    });
  }

  // ---------- 증강 선택 ----------

  private startAugmentPhase() {
    this.phase = 'augment';
    this.pickQueue = ['black', 'white'];
    this.refreshHighlight();
    this.showNextPick();
  }

  private showNextPick() {
    const team = this.pickQueue.shift();
    if (!team) {
      this.finishAugmentPhase();
      return;
    }

    const choices = this.augments.offer(team, AUGMENT_CHOICES);
    if (choices.length === 0) {
      this.showNextPick(); // 더 줄 증강이 없으면 건너뜀
      return;
    }

    this.picking = team;
    this.updateHud(); // 고르는 팀의 패널을 강조

    // AI는 카드를 띄우지 않고 잠깐 뒤에 자동으로 고름
    if (this.isAi(team)) {
      this.turnText.setText(`${TEAM_NAME[team]} 증강 선택 중...`);
      this.time.delayedCall(AI_PICK_MS, () => {
        this.augments.acquire(team, this.ai.chooseAugment(choices));
        this.updateHud();
        this.showNextPick();
      });
      return;
    }

    this.turnText.setText(`${TEAM_NAME[team]} 증강 선택`);
    this.picker.show(TEAM_NAME[team], choices, (aug) => {
      this.augments.acquire(team, aug);
      this.updateHud(); // 패널 목록에 새 증강이 반짝이며 추가됨
      this.showNextPick();
    });
  }

  private finishAugmentPhase() {
    this.picking = null;
    // 카드를 누른 클릭이 같은 프레임에 조준 입력으로 넘어가지 않도록 한 프레임 뒤에 전환
    this.time.delayedCall(0, () => this.enterAim());
  }

  // ---------- 게임 종료 ----------

  private gameOver(black: number, white: number) {
    this.phase = 'gameover';
    this.refreshHighlight();
    this.turnText.setText('');
    this.updateHud();

    const { width, height } = this.scale;
    const result =
      black === 0 && white === 0
        ? '무승부'
        : `${TEAM_NAME[black === 0 ? 'white' : 'black']} 승리!`;

    this.add.rectangle(width / 2, height / 2, width, height, 0x000000, 0.55).setDepth(100);
    this.add
      .text(width / 2, height / 2 - 20, result, {
        fontFamily: 'sans-serif',
        fontSize: '56px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setDepth(101);
    this.add
      .text(width / 2, height / 2 + 40, '클릭하면 다시 시작', {
        fontFamily: 'sans-serif',
        fontSize: '22px',
        color: '#dddddd',
      })
      .setOrigin(0.5)
      .setDepth(101);

    // 마지막 샷의 클릭으로 바로 재시작되지 않도록 잠깐 뒤에 입력 받음
    this.time.delayedCall(400, () => {
      this.input.once('pointerdown', () => this.scene.restart());
    });
  }

  // ---------- HUD ----------

  private countOf(team: Team) {
    return this.stones.filter((s) => s.team === team).length;
  }

  // 패널에서 강조할 팀: 증강 선택 중이면 고르는 팀, 아니면 차례인 팀
  private activeTeam(): Team | null {
    if (this.phase === 'augment') return this.picking;
    if (this.phase === 'gameover') return null;
    return this.turn;
  }

  private updateHud() {
    this.blackPanel.setCount(this.countOf('black'));
    this.whitePanel.setCount(this.countOf('white'));
    this.blackPanel.setAugments(this.augments.getOwned('black'));
    this.whitePanel.setAugments(this.augments.getOwned('white'));

    const active = this.activeTeam();
    this.blackPanel.setActive(active === 'black');
    this.whitePanel.setActive(active === 'white');

    if (this.phase === 'aim') {
      const who = this.isAi(this.turn) ? ' (AI)' : '';
      this.turnText.setText(`${TEAM_NAME[this.turn]} 차례${who}`);
    } else if (this.phase === 'moving') {
      this.turnText.setText('...');
    }
  }

  // 조준 단계에서는 상대 알을 흐리게
  private refreshHighlight() {
    for (const s of this.stones) {
      s.setAlpha(this.phase === 'aim' && s.team !== this.turn ? 0.55 : 1);
    }
  }

  // 잠깐 떠올랐다 사라지는 문구 (증강 발동 표시)
  private popup(x: number, y: number, text: string, color = 0xffffff) {
    const label = this.add
      .text(x, y, text, {
        fontFamily: 'sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        color: toCss(color),
        stroke: '#2a1d0a',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(50);
    this.tweens.add({
      targets: label,
      y: y - 30,
      alpha: 0,
      duration: 900,
      onComplete: () => label.destroy(),
    });
  }

  // ---------- 조준 표시 ----------

  private drawAim() {
    this.aim.clear();
    const s = this.dragging;
    if (!s) return;

    // 선택한 알 강조 링
    this.aim.lineStyle(3, OUTLINE, 1);
    this.aim.strokeCircle(s.x, s.y, s.radius + 6);

    const { angle, dist, power } = this.getDrag(s);
    if (dist < DEAD_ZONE) return; // 거의 안 당겼으면 화살표 없음 (발사 취소 구간)

    const dx = -Math.cos(angle); // 발사 방향 (당긴 반대쪽)
    const dy = -Math.sin(angle);

    // 정밀 조준 증강: 날아갈 경로와 처음 맞는 알 표시
    if (this.augments.hasAimGuide(s.team)) this.drawGuide(s, dx, dy);

    // 당기는 고무줄 (얇고 흐리게)
    this.aim.lineStyle(2, OUTLINE, 0.35);
    this.aim.lineBetween(s.x, s.y, s.x - dx * dist, s.y - dy * dist);

    // 발사 방향 화살표: 세게 당길수록 길고 빨갛게
    const start = s.radius + 4;
    const length = 20 + power * 140;
    const color = Phaser.Display.Color.GetColor(
      Phaser.Math.Linear(60, 255, power),
      Phaser.Math.Linear(200, 60, power),
      60,
    );
    this.drawArrow(
      s.x + dx * start, s.y + dy * start,
      s.x + dx * (start + length), s.y + dy * (start + length),
      color,
    );
  }

  // 점선 경로 + 처음 맞는 알 강조 (정밀 조준)
  private drawGuide(s: Stone, dx: number, dy: number) {
    // 판 가장자리까지의 거리
    const tx = dx > 0 ? (this.board.right - s.x) / dx : dx < 0 ? (this.board.left - s.x) / dx : Infinity;
    const ty = dy > 0 ? (this.board.bottom - s.y) / dy : dy < 0 ? (this.board.top - s.y) / dy : Infinity;
    let end = Math.min(tx, ty);

    // 경로상 처음 맞는 알 찾기
    let hit: Stone | null = null;
    for (const o of this.stones) {
      if (o === s) continue;
      const fx = o.x - s.x;
      const fy = o.y - s.y;
      const along = fx * dx + fy * dy; // 경로 방향으로의 거리
      if (along <= 0) continue;

      const r = o.radius + s.radius;
      const perp2 = fx * fx + fy * fy - along * along; // 경로에서 떨어진 거리의 제곱
      if (perp2 > r * r) continue;

      const t = along - Math.sqrt(r * r - perp2);
      if (t < end) {
        end = Math.max(t, 0);
        hit = o;
      }
    }

    // 점선
    this.aim.lineStyle(2, 0xffffff, 0.85);
    for (let d = s.radius + 10; d < end; d += 18) {
      const d2 = Math.min(d + 9, end);
      this.aim.lineBetween(s.x + dx * d, s.y + dy * d, s.x + dx * d2, s.y + dy * d2);
    }

    // 처음 맞는 알 강조
    if (hit) {
      this.aim.lineStyle(3, 0xffe066, 1);
      this.aim.strokeCircle(hit.x, hit.y, hit.radius + 5);
    }
  }

  private drawArrow(x1: number, y1: number, x2: number, y2: number, color: number) {
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const nx = -dy; // 수직 방향
    const ny = dx;
    const head = 18;
    const wing = 11;

    // 화살촉 밑변 중심
    const bx = x2 - dx * head;
    const by = y2 - dy * head;

    // 몸통: 어두운 외곽선 -> 색
    this.aim.lineStyle(10, OUTLINE, 0.9);
    this.aim.lineBetween(x1, y1, bx, by);
    this.aim.lineStyle(6, color, 1);
    this.aim.lineBetween(x1, y1, bx, by);

    // 화살촉: 어두운 외곽선(조금 크게) -> 색
    const tri = (grow: number, c: number) => {
      this.aim.fillStyle(c, 1);
      this.aim.fillTriangle(
        x2 + dx * grow, y2 + dy * grow,
        bx - dx * grow + nx * (wing + grow), by - dy * grow + ny * (wing + grow),
        bx - dx * grow - nx * (wing + grow), by - dy * grow - ny * (wing + grow),
      );
    };
    tri(3, OUTLINE);
    tri(0, color);
  }

  // 알에서 포인터까지의 각도, 거리(최대 MAX_DRAG), 세기(0~1)
  private getDrag(stone: Stone) {
    const dx = this.dragPos.x - stone.x;
    const dy = this.dragPos.y - stone.y;
    const dist = Math.min(Math.hypot(dx, dy), MAX_DRAG);
    return { angle: Math.atan2(dy, dx), dist, power: dist / MAX_DRAG };
  }

  // 광택과 테두리가 있는 돌 모양 텍스처
  private makeStoneTexture(key: string, base: number, outline: number) {
    if (this.textures.exists(key)) return; // 재시작 시 중복 생성 방지

    const R = STONE_RADIUS;
    const g = this.add.graphics();

    g.fillStyle(base, 1);
    g.fillCircle(R, R, R - 1);
    g.lineStyle(2, outline, 1);
    g.strokeCircle(R, R, R - 1);

    g.fillStyle(0x000000, 0.08); // 오른쪽 아래 은은한 그늘
    g.fillCircle(R + 5, R + 5, R * 0.55);
    g.fillStyle(0xffffff, 0.3); // 왼쪽 위 빛 반사
    g.fillCircle(R - 6, R - 6, R * 0.35);

    g.generateTexture(key, R * 2, R * 2);
    g.destroy();
  }
  // 장기알의 왕: 8각형 + 이중 테두리 + 王 (한 번만 만들어서 재사용)
  private makeKingTexture(key: string, base: number, mark: number) {
    if (this.textures.exists(key)) return;

    const R = STONE_RADIUS;
    const g = this.add.graphics();
    const gold = 0xc9962b;

    // 변이 위/아래/좌/우를 향하는 8각형
    const octagon = (radius: number) => {
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4;
        const x = R + Math.cos(a) * radius;
        const y = R + Math.sin(a) * radius;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
    };

    octagon(R);
    g.fillStyle(base, 1);
    g.fillPath();

    g.lineStyle(2.5, gold, 1);
    octagon(R);
    g.strokePath();
    g.lineStyle(1.5, gold, 0.7);
    octagon(R - 6);
    g.strokePath();

    // 王
    g.lineStyle(2.6, mark, 1);
    g.lineBetween(R - 7, R - 8, R + 7, R - 8); // 위 가로획
    g.lineBetween(R - 5, R, R + 5, R); // 가운데 가로획
    g.lineBetween(R - 8, R + 8, R + 8, R + 8); // 아래 가로획
    g.lineBetween(R, R - 8, R, R + 8); // 세로획

    g.generateTexture(key, R * 2, R * 2);
    g.destroy();
  }  
}