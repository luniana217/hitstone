import type Stone from '../objects/Stone';
import type { Team } from '../objects/Stone';
import type Rng from '../game/rng';
import { AUGMENT_FACTORIES } from './definitions';
import type { Augment, AugmentContext, Shot, TurnResult } from './types';

// 테스트용: 여기에 증강 id를 넣으면 그 증강이 우선 나옴. 평소엔 빈 배열로 둠.
// 예) ['chain', 'shockwave']
const DEBUG_FORCE: string[] = [];

export default class AugmentManager {
  private ctx: AugmentContext;
  private rng: Rng;
  private owned: Record<Team, Augment[]> = { black: [], white: [] };

  constructor(ctx: AugmentContext, rng: Rng) {
    this.ctx = ctx;
    this.rng = rng;
  }

  getOwned(team: Team): Augment[] {
    return this.owned[team];
  }

  // 아직 갖고 있지 않은 증강 중에서 무작위로 count개 제안 (시드 난수라 두 화면이 같은 결과)
  offer(team: Team, count = 3): Augment[] {
    const ownedIds = new Set(this.owned[team].map((a) => a.id));
    const pool = AUGMENT_FACTORIES.map((make) => make()).filter(
      (a) => !ownedIds.has(a.id),
    );

    const forced = pool.filter((a) => DEBUG_FORCE.includes(a.id));
    if (forced.length > 0) return forced.slice(0, count);

    return this.rng.shuffle(pool).slice(0, count);
  }

  acquire(team: Team, augment: Augment) {
    this.owned[team].push(augment);
    augment.onAcquire?.(this.ctx, team);
  }

  // 조준 경로 표시 증강이 있는지
  hasAimGuide(team: Team): boolean {
    return this.owned[team].some((a) => a.aimGuide);
  }

  // 내 차례가 시작될 때
  turnStart(team: Team) {
    for (const a of this.owned[team]) a.onTurnStart?.(this.ctx, team);
  }

  // 발사 직전에 호출: 보유 증강들이 shot을 수정
  applyShot(stone: Stone, shot: Shot) {
    for (const a of this.owned[stone.team]) a.onShot?.(this.ctx, stone, shot);
  }

  // 서로 다른 팀의 알이 부딪혔을 때: 양쪽 팀의 증강이 각자 반응
  collision(a: Stone, b: Stone) {
    if (a.team === b.team) return;
    for (const aug of this.owned[a.team]) aug.onCollision?.(this.ctx, a, b);
    for (const aug of this.owned[b.team]) aug.onCollision?.(this.ctx, b, a);
  }

  // 낙판 직전에 호출: true면 낙판이 취소됨
  interceptKnockout(stone: Stone): boolean {
    for (const a of this.owned[stone.team]) {
      if (a.onKnockout?.(this.ctx, stone)) return true;
    }
    return false;
  }

  // 턴이 끝났을 때: true면 같은 팀이 한 번 더 침
  wantsExtraTurn(team: Team, result: TurnResult): boolean {
    let extra = false;
    for (const a of this.owned[team]) {
      if (a.extraTurn?.(this.ctx, team, result)) extra = true;
    }
    return extra;
  }
}