import Phaser from 'phaser';
import type { Augment } from './types';
import Stone, { KING_SPEED, opponentOf } from '../objects/Stone';
// 알의 공기저항을 배율로 조정: 여러 증강이 겹쳐도 곱해지므로 얻는 순서와 상관없음
const scaleFriction = (s: Stone, k: number) => {
  s.setFrictionAir((s.body as MatterJS.BodyType).frictionAir * k);
};

// 증강은 팩토리 함수로 정의한다. 호출할 때마다 새 인스턴스가 나와서
// 부활처럼 "사용 여부" 같은 개별 상태를 안전하게 가질 수 있음.
export const AUGMENT_FACTORIES: Array<() => Augment> = [
  // ---------- 스탯형 ----------
     () => ({
    id: 'king',
    name: '왕',
    tier: 'gold',
    icon: '👑',
    color: 0x4dabf7,
    description: '가운데 알 하나가 장기알의 왕이 됩니다. 크고 무겁지만 느리게 나갑니다.',
    onAcquire: (ctx, team) => {
      // 판 가운데에 가장 가까운 알이 왕이 됨
      const candidates = ctx.stonesOf(team).filter((s) => !s.isKing);
      if (candidates.length === 0) return;
      const cx = ctx.board.centerX;
      candidates.sort((a, b) => Math.abs(a.x - cx) - Math.abs(b.x - cx));

      const king = candidates[0];
      king.becomeKing();
      ctx.popup(king.x, king.y - king.radius - 18, '왕!', 0xffd43b);
    },
    // 왕을 쏠 때만 속도가 줄어듦 (다른 알은 영향 없음)
    onShot: (_ctx, stone, shot) => {
      if (stone.isKing) shot.speed *= KING_SPEED;
    },
  }),

  () => ({
    id: 'split',
    name: '분열',
    tier: 'gold',
    icon: '🧬',
    color: 0x38d9a9,
    description: '내 알 하나가 둘로 나뉩니다. 각각 크기가 절반이 됩니다.',
    onAcquire: (ctx, team) => {
      // 왕이거나 이미 작아진 알은 제외
      const candidates = ctx.stonesOf(team).filter((s) => !s.isKing && s.scaleX > 0.6);
      if (candidates.length === 0) return;

      const parent = candidates[Math.floor(ctx.random() * candidates.length)];
      const half = parent.scaleX * 0.5;
      const { x, y } = parent;

      // 원래 알은 절반 크기로 줄이고, 옆에 같은 크기의 새 알을 만듦
      parent.setScale(half);
      parent.setPosition(x - 12, y);

      const child = ctx.spawnStone(team, x + 12, y);
      child.setScale(half);
      child.inheritFrom(parent);

      ctx.popup(x, y - 30, '분열!', 0x38d9a9);
    },
  }),
  () => ({
    id: 'heavy',
    name: '쇠공',
    tier: 'silver',
    icon: '⚙️',
    color: 0xbe4bdb,
    description: '내 알의 무게가 2.5배가 됩니다. 잘 밀리지 않고 상대를 강하게 밀어냅니다.',
    onAcquire: (ctx, team) => {
      ctx.stonesOf(team).forEach((s) => {
        s.setMass((s.body as MatterJS.BodyType).mass * 2.5);
      });
    },
  }),

  () => ({
    id: 'slippery',
    name: '미끄럼',
    tier: 'silver',
    icon: '🧊',
    color: 0x22b8cf,
    description: '내 알이 저항을 덜 받아 약 1.3배 더 멀리 나갑니다.',
    onAcquire: (ctx, team) => {
      ctx.stonesOf(team).forEach((s) => scaleFriction(s, 0.75));
    },
  }),

  () => ({
    id: 'mud',
    name: '진흙탕',
    tier: 'silver',
    icon: '🌧️',
    color: 0xa1887f,
    description: '상대 알이 더 빨리 멈춰 이동 거리가 약 30% 줄어듭니다.',
    onAcquire: (ctx, team) => {
      ctx.stonesOf(opponentOf(team)).forEach((s) => scaleFriction(s, 1.4));
    },
  }),

  () => ({
    id: 'grow',
    name: '성장',
    tier: 'silver',
    icon: '🌱',
    color: 0x12b886,
    description: '내 알이 매 턴 시작마다 5%씩 커집니다. (최대 1.5배)',
    onTurnStart: (ctx, team) => {
      ctx.stonesOf(team).forEach((s) => {
        const next = Math.min(s.scaleX * 1.05, 1.5);
        if (next > s.scaleX) s.setScale(next);
      });
    },
  }),

  // ---------- 발사형 ----------
  () => ({
    id: 'power',
    name: '강타',
    tier: 'silver',
    icon: '💥',
    color: 0xff6b6b,
    description: '내 알의 발사 속도가 25% 빨라집니다.',
    onShot: (ctx, stone, shot) => {
      shot.speed *= 1.25;
      ctx.popup(stone.x, stone.y - stone.radius - 18, '강타!', 0xff6b6b);
    },
  }),

  () => ({
    id: 'underdog',
    name: '투혼',
    tier: 'silver',
    icon: '🔥',
    color: 0xffc078,
    description: '내 알이 상대보다 적으면 발사 속도가 30% 빨라집니다.',
    onShot: (ctx, stone, shot) => {
      const mine = ctx.stonesOf(stone.team).length;
      const foes = ctx.stonesOf(opponentOf(stone.team)).length;
      if (mine < foes) {
        shot.speed *= 1.3;
        ctx.popup(stone.x, stone.y - stone.radius - 18, '투혼!', 0xffc078);
      }
    },
  }),

  () => ({
    id: 'gamble',
    name: '도박',
    tier: 'silver',
    icon: '🎲',
    color: 0x748ffc,
    description: '발사 속도가 1.6배가 되지만, 25% 확률로 절반이 됩니다.',
    onShot: (ctx, stone, shot) => {
      const bad = ctx.random() < 0.25;
      shot.speed *= bad ? 0.5 : 1.6;
      ctx.popup(
        stone.x,
        stone.y - stone.radius - 18,
        bad ? '쪽박…' : '대박!',
        bad ? 0xadb5bd : 0x748ffc,
      );
    },
  }),

  () => ({
    id: 'guide',
    name: '정밀 조준',
    tier: 'silver',
    icon: '🎯',
    color: 0xdee2e6,
    description: '조준할 때 알이 날아갈 경로와 처음 맞는 알이 표시됩니다.',
    aimGuide: true, // 실제 표시는 GameScene.drawGuide에서 처리
  }),

  // ---------- 상태/반응형 ----------
  (): Augment => {
    let used = false; // 인스턴스별 상태
    return {
      id: 'revive',
      name: '부활',
      tier: 'gold',
      icon: '✨',
      color: 0xfab005,
      description: '내 알이 처음 낙판하면 판 안쪽으로 되돌아옵니다. (1회)',
      onKnockout: (ctx, stone) => {
        if (used) return false;
        used = true;

        // 판 가장자리 안쪽으로 되돌리기
        const { board } = ctx;
        const m = stone.radius + 12;
        stone.setPosition(
          Phaser.Math.Clamp(stone.x, board.left + m, board.right - m),
          Phaser.Math.Clamp(stone.y, board.top + m, board.bottom - m),
        );
        stone.setVelocity(0, 0);
        stone.setAngularVelocity(0);

        ctx.popup(stone.x, stone.y - 30, '부활!', 0xfab005);
        return true; // 낙판 취소
      },
    };
  },

  (): Augment => {
    let lastUsed = -Infinity; // 마지막으로 발동한 턴
    return {
      id: 'chain',
      name: '연쇄',
      tier: 'gold',
      icon: '🔗',
      color: 0x69db7c,
      description: '상대 알을 떨어뜨리면 한 번 더 칠 수 있습니다. (연속 사용 불가)',
      extraTurn: (ctx, _team, result) => {
        if (result.enemyKnockouts === 0) return false;
        const now = ctx.turnCount();
        if (now - lastUsed < 2) return false; // 보너스 턴에서는 다시 발동하지 않음
        lastUsed = now;
        return true;
      },
    };
  },

  (): Augment => {
    let lastTurn = -1; // 마지막으로 발동한 턴
    return {
      id: 'shockwave',
      name: '충격파',
      tier: 'gold',
      icon: '🌀',
      color: 0xff922b,
      description: '내 알이 상대 알과 부딪히면 주변 상대 알이 바깥으로 밀려납니다. (턴당 1회)',
      onCollision: (ctx, mine, other) => {
        const now = ctx.turnCount();
        if (lastTurn === now) return;
        lastTurn = now;

        const x = (mine.x + other.x) / 2;
        const y = (mine.y + other.y) / 2;
        ctx.pushAway(x, y, 140, 0.08, opponentOf(mine.team));
        ctx.popup(x, y - 30, '충격파!', 0xff922b);
      },
    };
  },

  () => ({
    id: 'martyr',
    name: '동귀어진',
    tier: 'gold',
    icon: '💣',
    color: 0xf783ac,
    description: '내 알이 낙판할 때 주변 상대 알을 함께 끌고 갑니다.',
    onKnockout: (ctx, stone) => {
      // 음수 force: 낙판하는 알 쪽으로 상대 알을 끌어당김
      ctx.pushAway(stone.x, stone.y, 160, -0.05, opponentOf(stone.team));
      ctx.popup(stone.x, stone.y - 30, '동귀어진!', 0xf783ac);
      return false; // 낙판은 그대로 진행
    },
  }),
];