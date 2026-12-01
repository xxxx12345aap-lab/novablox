import Peer, { type DataConnection, type MediaConnection } from 'peerjs';
import type { AvatarConfig, EmoteId } from './catalog';

export interface RemoteStatePacket {
  type: 'state';
  from: string;
  roomId: string;
  pos: { x: number; y: number; z: number };
  yaw: number;
  speed: number;
  vy: number;
  onGround: boolean;
  isClimbing: boolean;
  isSeated: boolean;
  emote: EmoteId | null;
  avatar: AvatarConfig;
  acc: string | null;
  micOn: boolean;
  micSpeaking: boolean;
}

export type NetworkPacket =
  | RemoteStatePacket
  | { type: 'chat'; from: string; roomId: string; text: string }
  | { type: 'friend_req'; from: string; to?: string; avatar: AvatarConfig; acc: string | null }
  | { type: 'friend_accept'; from: string; to?: string; avatar: AvatarConfig; acc: string | null }
  | { type: 'presence'; from: string; to?: string; avatar: AvatarConfig; acc: string | null; inGame: boolean; roomId: string }
  | { type: 'game_invite'; from: string; to?: string; roomId: string }
  | { type: 'join_room'; from: string; peerId: string }
  | { type: 'peer_list'; peers: string[] }
  | { type: 'room_full' };

export function usernameToPeerId(name: string): string {
  const clean = name.trim().toLowerCase();
  let hex = '';
  for (let i = 0; i < clean.length; i++) {
    hex += clean.charCodeAt(i).toString(16).padStart(4, '0');
  }
  return `nvx_u_${hex}`;
}

export class NovaNetworkManager {
  private peer: Peer | null = null;
  private hostRelayPeer: Peer | null = null;
  private bcChannel: BroadcastChannel | null = null;
  private serverConn: DataConnection | null = null;
  private roomClientConns = new Map<string, DataConnection>();
  private directConns = new Map<string, DataConnection>();
  private voiceCalls = new Map<string, MediaConnection>();
  private username = '';
  private currentRoomId = 'main_s1';
  private inGame = false;
  private micStream: MediaStream | null = null;
  private volumeLevel = 8;

  public onStatusChange: (online: boolean, label: string) => void = () => {};
  public onPacket: (packet: NetworkPacket) => void = () => {};
  public onPeerRoomReady: () => void = () => {};

  public start(username: string): void {
    this.username = username;
    if ('BroadcastChannel' in window) {
      if (this.bcChannel) this.bcChannel.close();
      this.bcChannel = new BroadcastChannel('novablox_global_bus');
      this.bcChannel.onmessage = (e) => {
        const msg = e.data as NetworkPacket & { to?: string };
        if (!msg || ('from' in msg && msg.from === this.username)) return;
        if (msg.to && msg.to.toLowerCase() !== this.username.toLowerCase()) return;
        this.onPacket(msg);
      };
    }

    try {
      if (this.peer) this.peer.destroy();
      this.peer = new Peer(usernameToPeerId(username), { debug: 0 });
      this.peer.on('open', () => {
        this.onStatusChange(true, 'متصل بالشبكة');
        if (this.inGame && this.currentRoomId) {
          this.connectToPublicRoom(this.currentRoomId, 1);
        }
      });
      this.peer.on('connection', (conn) => {
        this.directConns.set(conn.peer, conn);
        conn.on('data', (d) => this.onPacket(d as NetworkPacket));
      });
      this.peer.on('call', (call) => {
        call.answer(this.micStream || undefined);
        this.handleVoiceCall(call);
      });
      this.peer.on('error', () => {
        this.onStatusChange(false, 'وضع محلي');
      });
    } catch {
      this.onStatusChange(false, 'وضع محلي');
    }
  }

  public setInGame(inGame: boolean, roomId: string): void {
    this.inGame = inGame;
    this.currentRoomId = roomId;
  }

  public setMicStream(stream: MediaStream | null): void {
    this.micStream = stream;
  }

  public setVolume(vol: number): void {
    this.volumeLevel = vol;
    for (const pid of this.voiceCalls.keys()) {
      const audio = document.getElementById(`voice-audio-${pid}`) as HTMLAudioElement | null;
      if (audio) audio.volume = vol / 10;
    }
  }

  public callPeerVoice(targetUsername: string): void {
    if (!this.peer || !this.peer.open || !this.micStream) return;
    const pid = usernameToPeerId(targetUsername);
    if (!this.voiceCalls.has(pid)) {
      const call = this.peer.call(pid, this.micStream);
      if (call) this.handleVoiceCall(call);
    }
  }

  private handleVoiceCall(call: MediaConnection): void {
    this.voiceCalls.set(call.peer, call);
    call.on('stream', (remoteStream) => {
      let audio = document.getElementById(`voice-audio-${call.peer}`) as HTMLAudioElement | null;
      if (!audio) {
        audio = document.createElement('audio');
        audio.id = `voice-audio-${call.peer}`;
        audio.autoplay = true;
        audio.setAttribute('playsinline', 'true');
        document.body.appendChild(audio);
      }
      audio.srcObject = remoteStream;
      audio.volume = this.volumeLevel / 10;
    });
    call.on('close', () => {
      this.voiceCalls.delete(call.peer);
      const audio = document.getElementById(`voice-audio-${call.peer}`);
      if (audio) audio.remove();
    });
  }

  public connectToPublicRoom(roomId: string, slotIndex = 1): void {
    this.currentRoomId = roomId;
    const roomPeerId = `nvx_auto_srv_${roomId.replace(/[^a-zA-Z0-9_]/g, '')}`;
    this.leaveRoom();
    if (!this.peer || !this.peer.open) return;

    let connected = false;
    const tryConn = this.peer.connect(roomPeerId, { reliable: false });
    this.serverConn = tryConn;

    const timer = window.setTimeout(() => {
      if (!connected) this.becomeRoomHost(roomPeerId, slotIndex);
    }, 2000);

    tryConn.on('open', () => {
      connected = true;
      window.clearTimeout(timer);
      tryConn.send({ type: 'join_room', from: this.username, peerId: this.peer!.id });
      this.onPeerRoomReady();
    });

    tryConn.on('data', (raw) => {
      const d = raw as NetworkPacket;
      if (d && d.type === 'room_full' && slotIndex < 10) {
        tryConn.close();
        const nextSlot = slotIndex + 1;
        this.connectToPublicRoom(`main_s${nextSlot}`, nextSlot);
        return;
      }
      if (d && d.type === 'peer_list' && this.micStream && this.peer) {
        d.peers.forEach((pid) => {
          if (pid !== this.peer!.id && !this.voiceCalls.has(pid)) {
            const c = this.peer!.call(pid, this.micStream!);
            if (c) this.handleVoiceCall(c);
          }
        });
      }
      this.onPacket(d);
    });

    tryConn.on('close', () => {
      if (this.inGame && this.currentRoomId === roomId) {
        window.setTimeout(() => this.connectToPublicRoom(roomId, slotIndex), 1000);
      }
    });

    tryConn.on('error', () => {
      window.clearTimeout(timer);
      if (!connected) this.becomeRoomHost(roomPeerId, slotIndex);
    });
  }

  private becomeRoomHost(roomPeerId: string, slotIndex: number): void {
    if (this.hostRelayPeer) return;
    this.hostRelayPeer = new Peer(roomPeerId, { debug: 0 });
    this.hostRelayPeer.on('connection', (c) => {
      if (this.roomClientConns.size + 1 >= 16) {
        c.on('open', () => {
          c.send({ type: 'room_full' });
          window.setTimeout(() => c.close(), 200);
        });
        return;
      }
      this.roomClientConns.set(c.peer, c);
      c.on('data', (raw) => {
        const d = raw as NetworkPacket;
        this.onPacket(d);
        for (const [pid, cc] of this.roomClientConns.entries()) {
          if (pid !== c.peer && cc.open) cc.send(d);
        }
        if (d && d.type === 'join_room' && this.peer) {
          c.send({ type: 'peer_list', peers: [this.peer.id, ...Array.from(this.roomClientConns.keys())] });
        }
      });
      c.on('close', () => this.roomClientConns.delete(c.peer));
    });
    this.hostRelayPeer.on('error', (err: { type?: string }) => {
      if (err.type === 'unavailable-id') {
        this.hostRelayPeer = null;
        window.setTimeout(() => this.connectToPublicRoom(this.currentRoomId, slotIndex), 600);
      }
    });
  }

  public leaveRoom(): void {
    if (this.hostRelayPeer) {
      try { this.hostRelayPeer.destroy(); } catch {}
      this.hostRelayPeer = null;
    }
    if (this.serverConn) {
      try { this.serverConn.close(); } catch {}
      this.serverConn = null;
    }
    this.roomClientConns.clear();
  }

  public broadcastRoomPacket(payload: Omit<RemoteStatePacket, 'from' | 'roomId'> | { type: 'chat'; text: string }): void {
    const pkt = { ...payload, from: this.username, roomId: this.currentRoomId } as NetworkPacket;
    if (this.bcChannel) this.bcChannel.postMessage(pkt);
    if (this.hostRelayPeer && this.hostRelayPeer.open) {
      for (const c of this.roomClientConns.values()) {
        if (c.open) c.send(pkt);
      }
    } else if (this.serverConn && this.serverConn.open) {
      this.serverConn.send(pkt);
    }
  }

  public sendPacketToUser(targetUsername: string, payload: Record<string, unknown>): void {
    const pkt = { ...payload, from: this.username, to: targetUsername };
    if (this.bcChannel) this.bcChannel.postMessage(pkt);
    if (this.peer && this.peer.open) {
      const pid = usernameToPeerId(targetUsername);
      let c = this.directConns.get(pid);
      if (c && c.open) {
        c.send(pkt);
      } else {
        c = this.peer.connect(pid, { reliable: true });
        c.on('open', () => {
          this.directConns.set(pid, c!);
          c!.send(pkt);
        });
        c.on('data', (d) => this.onPacket(d as NetworkPacket));
      }
    }
  }

  public destroy(): void {
    this.leaveRoom();
    if (this.bcChannel) this.bcChannel.close();
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
  }
}
