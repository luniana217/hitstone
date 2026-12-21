import Phaser from 'phaser';
import GameScene from './scenes/GameScene';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  width: 1280, // 양옆에 팀 패널이 들어갈 자리
  height: 900,
  backgroundColor: '#2b2b2b',
  physics: {
    default: 'matter',
    matter: {
      gravity: { x: 0, y: 0 }, // 탑뷰 게임이라 중력 없음
      debug: false,
    },
  },
  scene: [GameScene],
});