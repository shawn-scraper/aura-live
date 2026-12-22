const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));

let waitingUser = null;
const partners = new Map();

function disconnectPartner(socket) {
  const partnerId = partners.get(socket.id);
  if (partnerId) {
    io.to(partnerId).emit('partner-disconnected');
    partners.delete(partnerId);
    partners.delete(socket.id);
  }
  if (waitingUser && waitingUser.id === socket.id) {
    waitingUser = null;
  }
}

io.on('connection', (socket) => {
  io.emit('online-count', io.engine.clientsCount);

  socket.on('find-partner', (meta = {}) => {
    disconnectPartner(socket);

    const safeTag = typeof meta.tag === 'string' ? meta.tag.slice(0, 24) : 'Global';
    socket.data.tag = safeTag;

    if (waitingUser && waitingUser.id !== socket.id) {
      const partner = waitingUser;
      waitingUser = null;

      partners.set(socket.id, partner.id);
      partners.set(partner.id, socket.id);

      socket.emit('matched', { initiator: true, mode: 'chat', tag: partner.data.tag || 'Global' });
      partner.emit('matched', { initiator: false, mode: 'chat', tag: safeTag });
    } else {
      waitingUser = socket;
      socket.emit('waiting');
    }
  });

  socket.on('chat-message', (msg) => {
    const partnerId = partners.get(socket.id);
    if (partnerId && typeof msg === 'string' && msg.trim()) {
      io.to(partnerId).emit('chat-message', msg.trim().slice(0, 350));
    }
  });

  socket.on('typing', (isTyping) => {
    const partnerId = partners.get(socket.id);
    if (partnerId) io.to(partnerId).emit('typing', Boolean(isTyping));
  });

  socket.on('upgrade-request', (mode) => {
    const partnerId = partners.get(socket.id);
    if (!partnerId) return;
    if (mode === 'audio' || mode === 'video') {
      io.to(partnerId).emit('upgrade-request', { mode });
    }
  });

  socket.on('upgrade-response', ({ mode, accepted }) => {
    const partnerId = partners.get(socket.id);
    if (!partnerId) return;
    io.to(partnerId).emit('upgrade-response', { mode, accepted: Boolean(accepted) });
  });

  socket.on('signal', (data) => {
    const partnerId = partners.get(socket.id);
    if (partnerId) io.to(partnerId).emit('signal', data);
  });

  socket.on('stop-chat', () => {
    disconnectPartner(socket);
  });

  socket.on('disconnect', () => {
    disconnectPartner(socket);
    io.emit('online-count', io.engine.clientsCount);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`AURA.LIVE running on port ${PORT}`));
