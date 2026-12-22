import Phaser from 'phaser';
import LobbyScene from './scenes/LobbyScene';
import GameScene from './scenes/GameScene';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  width: 1280, // 판(800) + 양옆 팀 패널
  height: 900,
  backgroundColor: '#2b2b2b',
  scale: {
    mode: Phaser.Scale.FIT, // 창 크기에 맞춰 비율 유지하며 축소/확대
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'matter',
    matter: {
      gravity: { x: 0, y: 0 }, // 탑뷰 게임이라 중력 없음
      debug: false,
    },
  },
  scene: [LobbyScene, GameScene],
});