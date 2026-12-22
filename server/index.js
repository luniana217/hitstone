import { createServer } from 'node:http';
import { Server } from 'socket.io';

const PORT = process.env.PORT || 3001;

const httpServer = createServer((req, res) => {
  res.writeHead(200);
  res.end('alkkagi server');
});
const io = new Server(httpServer, { cors: { origin: '*' } });

// 방 코드 -> { host, guest, seed }
const rooms = new Map();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 글자(0/O, 1/I) 제외

function makeCode() {
  for (;;) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
}

function leave(socket) {
  const code = socket.data.room;
  if (!code) return;
  socket.to(code).emit('opponentLeft');
  rooms.delete(code);
  socket.leave(code);
  socket.data.room = undefined;
}

io.on('connection', (socket) => {
  socket.on('createRoom', (cb) => {
    leave(socket);
    const code = makeCode();
    rooms.set(code, {
      host: socket.id,
      guest: null,
      seed: Math.floor(Math.random() * 2 ** 31),
    });
    socket.data.room = code;
    socket.join(code);
    cb({ ok: true, code });
  });

  socket.on('joinRoom', (rawCode, cb) => {
    const code = String(rawCode ?? '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return cb({ ok: false, error: '방을 찾을 수 없어요' });
    if (room.guest) return cb({ ok: false, error: '이미 가득 찬 방이에요' });
    if (room.host === socket.id) return cb({ ok: false, error: '내가 만든 방이에요' });

    room.guest = socket.id;
    socket.data.room = code;
    socket.join(code);
    cb({ ok: true });

    // 두 사람에게 각자의 팀과 같은 시드를 알려주고 게임 시작
    io.to(room.host).emit('start', { team: 'black', seed: room.seed });
    io.to(room.guest).emit('start', { team: 'white', seed: room.seed });
  });

  // 게임 메시지는 내용을 보지 않고 상대에게 그대로 전달
  socket.on('msg', (data) => {
    const code = socket.data.room;
    if (code) socket.to(code).emit('msg', data);
  });

  socket.on('disconnect', () => leave(socket));
});

httpServer.listen(PORT, () => {
  console.log(`알까기 서버 실행 중: http://localhost:${PORT}`);
});