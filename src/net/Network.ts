import { io, type Socket } from 'socket.io-client';
import type { Team } from '../objects/Stone';

// 서버 주소. 외부에 서버를 올리면 .env 파일에 VITE_SERVER_URL=https://내서버 로 지정
const SERVER_URL: string =
  import.meta.env.VITE_SERVER_URL ?? `http://${window.location.hostname}:3001`;

// 두 화면이 주고받는 메시지
export type NetMsg =
  | { t: 'aim'; id: number; x: number; y: number } // 상대 조준 미리보기
  | { t: 'aimEnd' }
  | { t: 'shot'; id: number; angle: number; power: number } // 발사
  | { t: 'pick'; augment: string } // 증강 선택
  | { t: 'sync'; turn: number; hash: number } // 결과 일치 확인
  | { t: 'restart' }; // 다시 시작 동의

export interface StartInfo {
  team: Team;
  seed: number;
}

interface Ack {
  ok: boolean;
  code?: string;
  error?: string;
}

class Network {
  private socket: Socket | null = null;
  private handler: ((m: NetMsg) => void) | null = null;
  private buffer: NetMsg[] = []; // 받을 준비가 되기 전에 도착한 메시지

  connect(): Promise<void> {
    if (this.socket?.connected) return Promise.resolve();
    this.disconnect();

    const socket = io(SERVER_URL, { transports: ['websocket'] });
    this.socket = socket;

    socket.on('msg', (m: NetMsg) => {
      if (this.handler) this.handler(m);
      else this.buffer.push(m);
    });

    return new Promise((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', () => {
        this.disconnect();
        reject(new Error('connect_failed'));
      });
    });
  }

  createRoom(): Promise<string> {
    return new Promise((resolve, reject) => {
      this.socket?.emit('createRoom', (res: Ack) => {
        if (res.ok && res.code) resolve(res.code);
        else reject(new Error(res.error ?? '방을 만들 수 없어요'));
      });
    });
  }

  joinRoom(code: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket?.emit('joinRoom', code, (res: Ack) => {
        if (res.ok) resolve();
        else reject(new Error(res.error ?? '입장할 수 없어요'));
      });
    });
  }

  onStart(cb: (info: StartInfo) => void) {
    this.socket?.once('start', cb);
  }

  onOpponentLeft(cb: () => void) {
    this.socket?.on('opponentLeft', cb);
  }

  onMessage(cb: (m: NetMsg) => void) {
    this.handler = cb;
    const queued = this.buffer;
    this.buffer = [];
    queued.forEach(cb);
  }

  send(m: NetMsg) {
    this.socket?.emit('msg', m);
  }

  // 게임 장면이 끝날 때 핸들러만 정리 (연결은 유지)
  clearHandlers() {
    this.handler = null;
    this.socket?.off('opponentLeft');
  }

  disconnect() {
    this.socket?.disconnect();
    this.socket = null;
    this.handler = null;
    this.buffer = [];
  }
}

export const network = new Network();