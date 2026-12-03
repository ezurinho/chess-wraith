'use strict';

// A CDP client small enough to read: Node 22's own WebSocket, one promise per
// message id, and page sessions by Target.attachToTarget. There is no driver
// package between the harness and what Chrome actually receives.

class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;

    socket.addEventListener('message', (event) => {
      let message;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (message.id && this.pending.has(message.id)) {
        const job = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) job.reject(new Error(`${message.error.message} (${message.error.code})`));
        else job.resolve(message.result);
        return;
      }
      if (!message.method) return;
      for (const handler of this.listeners.get(message.method) || []) {
        handler(message.params || {}, message.sessionId);
      }
    });

    socket.addEventListener('close', () => {
      this.closed = true;
      for (const job of this.pending.values()) job.reject(new Error('CDP closed'));
      this.pending.clear();
    });
  }

  send(method, params = {}, sessionId) {
    if (this.closed) return Promise.reject(new Error(`CDP closed before ${method}`));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const message = { id, method, params };
      if (sessionId) message.sessionId = sessionId;
      try {
        this.socket.send(JSON.stringify(message));
      } catch (error) {
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  on(method, handler) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(handler);
    return () => {
      const list = this.listeners.get(method) || [];
      const index = list.indexOf(handler);
      if (index >= 0) list.splice(index, 1);
    };
  }

  async evaluate(expression, sessionId) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    }, sessionId);
    if (result.exceptionDetails) {
      const exception = result.exceptionDetails.exception;
      const detail = exception && (exception.description || exception.value);
      throw new Error(`page threw: ${detail || result.exceptionDetails.text}`);
    }
    return result.result.value;
  }

  close() {
    try {
      this.socket.close();
    } catch {
      /* already closed */
    }
  }
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const WebSocketImpl = globalThis.WebSocket;
    if (typeof WebSocketImpl !== 'function') {
      reject(new Error('Node 22+ is required (global WebSocket missing)'));
      return;
    }
    const socket = new WebSocketImpl(wsUrl);
    const fail = () => reject(new Error(`CDP websocket failed: ${wsUrl}`));
    socket.addEventListener('error', fail, { once: true });
    socket.addEventListener('open', () => {
      socket.removeEventListener('error', fail);
      resolve(new CdpClient(socket));
    }, { once: true });
  });
}

module.exports = { connect };
