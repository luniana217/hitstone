import type Phaser from 'phaser';
import type Stone from '../objects/Stone';
import type { Team } from '../objects/Stone';

export type Tier = 'silver' | 'gold' | 'prismatic';

// 발사 정보. onShot 훅이 값을 수정하면 그대로 반영됨
export interface Shot {
  speed: number;
}

// 한 턴이 끝났을 때의 결과
export interface TurnResult {
  /** 이번 턴에 낙판한 상대 알 수 */
  enemyKnockouts: number;
}

// 증강이 게임에 접근할 때 쓰는 통로
export interface AugmentContext {
  scene: Phaser.Scene;
  board: Phaser.Geom.Rectangle;
  stonesOf(team: Team): Stone[];
  /** 해당 위치에 잠깐 떠올랐다 사라지는 문구 */
  popup(x: number, y: number, text: string, color?: number): void;
  /** 지금까지 끝난 턴 수 (현재 진행 중인 턴은 제외) */
  turnCount(): number;
  /**
   * (x, y) 주변 radius 안의 알에 힘을 가함. force가 양수면 바깥으로 밀고
   * 음수면 중심 쪽으로 끌어당김. 가까울수록 강하고, 질량이 클수록 덜 움직임.
   * team을 주면 그 팀의 알만 영향을 받음.
   */
  pushAway(x: number, y: number, radius: number, force: number, team?: Team): void;
  spawnStone(team: Team, x: number, y: number): Stone;
    /** 0 이상 1 미만의 난수. 온라인에서 두 화면이 같은 값을 보도록 Math.random 대신 사용 */
  random(): number;
}

export interface Augment {
  id: string;
  name: string;
  tier: Tier;
  /** 카드와 HUD에 표시되는 아이콘(이모지) */
  icon: string;
  /** HUD와 카드에 쓰는 고유 색 (0xRRGGBB) */
  color: number;
  description: string;

  /** true면 조준할 때 날아갈 경로와 처음 맞는 알을 미리 보여줌 */
  aimGuide?: boolean;

  /** 증강을 고른 즉시 한 번 호출 */
  onAcquire?(ctx: AugmentContext, team: Team): void;
  /** 내 차례가 시작될 때 호출 */
  onTurnStart?(ctx: AugmentContext, team: Team): void;
  /** 내 알을 발사할 때 호출. shot을 수정해서 속도 등을 바꿈 */
  onShot?(ctx: AugmentContext, stone: Stone, shot: Shot): void;
  /** 내 알이 상대 알과 부딪힐 때 호출 */
  onCollision?(ctx: AugmentContext, mine: Stone, other: Stone): void;
  /** 내 알이 낙판할 때 호출. true를 반환하면 낙판 취소 */
  onKnockout?(ctx: AugmentContext, stone: Stone): boolean;
  /** 내 턴이 끝났을 때 호출. true를 반환하면 같은 팀이 한 번 더 침 */
  extraTurn?(ctx: AugmentContext, team: Team, result: TurnResult): boolean;
}