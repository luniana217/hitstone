import Phaser from 'phaser';

export type Team = 'black' | 'white';
export const STONE_RADIUS = 20;
export const STONE_FRICTION_AIR = 0.06; // 클수록 빨리 멈춤
export const KING_SCALE = 2; // 왕의 크기 배율 (1이면 모양만 바뀌고 크기는 그대로)
export const KING_MASS = 1.5;
export const KING_SPEED = 0.7; // 왕의 발사 속도 배율 (1이면 일반 알과 같음)
export const opponentOf = (team: Team): Team => (team === 'black' ? 'white' : 'black');

export default class Stone extends Phaser.Physics.Matter.Image {
  readonly team: Team;
  isKing = false;
    uid = -1; // 알 번호 (GameScene이 만들 때 부여)

  constructor(scene: Phaser.Scene, x: number, y: number, team: Team) {
    super(scene.matter.world, x, y, `stone-${team}`);
    scene.add.existing(this);

    this.team = team;
    this.setCircle(STONE_RADIUS).setBounce(0.9).setFrictionAir(STONE_FRICTION_AIR);
  }

  // 현재 크기를 반영한 반지름 (왕, 성장, 분열 같은 증강 대응)
  get radius() {
    return STONE_RADIUS * this.scaleX;
  }

  // 장기알의 왕으로 바뀜: 8각형 모양 + 더 크고(면적만큼) 무거움
  becomeKing() {
    if (this.isKing) return;
    this.isKing = true;
    this.setTexture(`stone-king-${this.team}`);
    this.setScale(this.scaleX * KING_SCALE);
    this.setMass((this.body as MatterJS.BodyType).mass * KING_MASS);
  }

  // 부모 알의 마찰과 밀도를 이어받음 (분열로 생긴 알에 사용)
  inheritFrom(parent: Stone) {
    const pb = parent.body as MatterJS.BodyType;
    this.setFrictionAir(pb.frictionAir);
    this.setDensity(pb.density);
  }
}