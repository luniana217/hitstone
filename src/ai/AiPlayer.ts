import Phaser from 'phaser';
import type Stone from '../objects/Stone';
import type { Team } from '../objects/Stone';
import type { Augment } from '../augments/types';
import { KING_SPEED } from '../objects/Stone';

export interface AiLevel {
  angleNoiseDeg: number; // 조준 각도 오차 (±도)
  powerNoise: number; // 세기 오차 (±, 0~1 비율)
  mistakeChance: number; // 최선이 아닌 수를 둘 확률
  randomAugment: boolean; // 증강을 무작위로 고름
}

export type AiLevelName = 'easy' | 'normal' | 'hard';

export const AI_LEVELS: Record<AiLevelName, AiLevel> = {
  easy: { angleNoiseDeg: 9, powerNoise: 0.2, mistakeChance: 0.35, randomAugment: true },
  normal: { angleNoiseDeg: 4, powerNoise: 0.1, mistakeChance: 0.12, randomAugment: false },
  hard: { angleNoiseDeg: 1.5, powerNoise: 0.04, mistakeChance: 0.03, randomAugment: false },
};

// AI가 증강을 고를 때의 선호도 (높을수록 선호, 모르는 증강은 1)
const AUGMENT_VALUE: Record<string, number> = {
  revive: 3,
  chain: 3,
  heavy: 2.5,
  king: 2,
  split: 1.5,
  power: 2,
  shockwave: 2,
  underdog: 2,
  grow: 2,
  mud: 2,
  martyr: 1.5,
  slippery: 1,
  gamble: 1,
  guide: 0.5, // AI는 조준 표시가 필요 없음
};

export interface AiShot {
  stone: Stone;
  angle: number; // 알이 날아갈 방향(라디안)
  power: number; // 0~1
}

export interface AiWorld {
  stones: Stone[];
  board: Phaser.Geom.Rectangle;
  maxSpeed: number; // 세기 1일 때의 발사 속도
}

interface Candidate extends AiShot {
  score: number;
}

const RESTITUTION = 0.9; // 알의 반발계수 (Stone.ts의 setBounce와 같게)

export default class AiPlayer {
  private level: AiLevel;

  constructor(level: AiLevel) {
    this.level = level;
  }

  chooseShot(team: Team, world: AiWorld): AiShot | null {
    const { stones, board, maxSpeed } = world;
    const mine = stones.filter((s) => s.team === team);
    const foes = stones.filter((s) => s.team !== team);
    if (mine.length === 0 || foes.length === 0) return null;

    // 모든 (내 알, 상대 알) 조합을 평가
    const cands: Candidate[] = [];
    for (const m of mine) {
      for (const f of foes) {
        const c = this.evaluate(m, f, stones, board, maxSpeed);
        if (c) cands.push(c);
      }
    }

    // 전부 다른 알에 막혀 있으면 가장 가까운 쌍을 중간 세기로 침
    if (cands.length === 0) {
      let best: { m: Stone; f: Stone; d: number } | null = null;
      for (const m of mine) {
        for (const f of foes) {
          const d = Phaser.Math.Distance.Between(m.x, m.y, f.x, f.y);
          if (!best || d < best.d) best = { m, f, d };
        }
      }
      if (!best) return null;
      return {
        stone: best.m,
        angle: Math.atan2(best.f.y - best.m.y, best.f.x - best.m.x),
        power: 0.6,
      };
    }

    cands.sort((a, b) => b.score - a.score);

    // 난이도: 가끔 최선이 아닌 수를 둠
    let pick = cands[0];
    if (cands.length > 1 && Math.random() < this.level.mistakeChance) {
      pick = cands[Phaser.Math.Between(1, Math.min(cands.length - 1, 3))];
    }

    // 조준/세기 오차
    const angleNoise = Phaser.Math.DegToRad(this.level.angleNoiseDeg);
    const powerNoise = this.level.powerNoise;
    return {
      stone: pick.stone,
      angle: pick.angle + Phaser.Math.FloatBetween(-angleNoise, angleNoise),
      power: Phaser.Math.Clamp(
        pick.power + Phaser.Math.FloatBetween(-powerNoise, powerNoise),
        0.15,
        1,
      ),
    };
  }

  chooseAugment(choices: Augment[]): Augment {
    if (this.level.randomAugment) return Phaser.Utils.Array.GetRandom(choices);

    let best = choices[0];
    let bestScore = -Infinity;
    for (const a of choices) {
      const score = (AUGMENT_VALUE[a.id] ?? 1) + Math.random() * 1.5;
      if (score > bestScore) {
        best = a;
        bestScore = score;
      }
    }
    return best;
  }

  // 내 알 m으로 상대 알 f를 쳤을 때의 결과를 간단한 물리 모델로 추정
  private evaluate(
    m: Stone,
    f: Stone,
    all: Stone[],
    board: Phaser.Geom.Rectangle,
    maxSpeed: number,
  ): Candidate | null {
    const dx = f.x - m.x;
    const dy = f.y - m.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return null;
    const ux = dx / dist;
    const uy = dy / dist;

    // 경로에 다른 알이 있으면 제외 (그 알을 노리는 후보가 따로 평가됨)
    for (const o of all) {
      if (o === m || o === f) continue;
      if (pointToSegment(o.x, o.y, m.x, m.y, f.x, f.y) < o.radius + m.radius) return null;
    }

    const mb = m.body as MatterJS.BodyType;
    const fb = f.body as MatterJS.BodyType;
    const fricM = mb.frictionAir;
    const fricF = fb.frictionAir;

    // 상대 알의 중심이 판 밖으로 나가려면 이동해야 하는 거리
    const edge = distanceToEdge(f.x, f.y, ux, uy, board) + 12;

    // 이동 가능 거리 ≈ 속도 ÷ 마찰, 거리 d를 가면 속도가 마찰×d만큼 줄어든다는 모델
    const transfer = ((1 + RESTITUTION) * mb.mass) / (mb.mass + fb.mass); // 충돌 후 상대 속도 / 충돌 직전 속도
    const vFoeNeeded = edge * fricF;
    const vImpact = vFoeNeeded / transfer;
    const travel = Math.max(dist - (m.radius + f.radius), 0);
    const v0 = vImpact + fricM * travel; // 기존: const need = v0 / maxSpeed;
    const need = v0 / (m.isKing ? maxSpeed * KING_SPEED : maxSpeed); // 필요한 세기 (1 초과면 낙판 불가) // 

    const feasible = need <= 1;
    const power = feasible ? Math.min(1, need * 1.12 + 0.04) : 1; // 오차를 감안해 살짝 세게

    // 빗나가면 내 알이 판 밖으로 나갈 위험
    const edgeSelf = distanceToEdge(m.x, m.y, ux, uy, board);
    const selfRisk = v0 / fricM > edgeSelf ? 8 : 0;

    const score = feasible
      ? 100 - need * 15 - selfRisk // 낙판 가능: 쉬운 샷일수록 높은 점수
      : 40 - (edge / board.width) * 40 - selfRisk; // 불가능: 가장자리에 가까운 상대 알 우선

    return { stone: m, angle: Math.atan2(dy, dx), power, score };
  }
}

// 점 (px,py)에서 선분 AB까지의 거리
function pointToSegment(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number,
) {
  const abx = bx - ax;
  const aby = by - ay;
  const t = Phaser.Math.Clamp(
    ((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby),
    0,
    1,
  );
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

// (x,y)에서 방향 (ux,uy)로 갈 때 판 가장자리까지의 거리
function distanceToEdge(
  x: number, y: number,
  ux: number, uy: number,
  board: Phaser.Geom.Rectangle,
) {
  const tx = ux > 0 ? (board.right - x) / ux : ux < 0 ? (board.left - x) / ux : Infinity;
  const ty = uy > 0 ? (board.bottom - y) / uy : uy < 0 ? (board.top - y) / uy : Infinity;
  return Math.min(tx, ty);
}