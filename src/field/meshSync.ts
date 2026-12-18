import { useField } from "@/field/store";

export type MeshPeer = {
  id: string;
  name: string;
  role: string;
  lastSeen: string;
  rssi?: number;
  packetsSynced: number;
};

export type MeshMessage = {
  type: "PACKET_SYNC" | "OUTBOX_PUSH" | "PEER_PING";
  senderId: string;
  senderName: string;
  timestamp: string;
  payload?: unknown;
};

class MeshSyncManager {
  private channel: BroadcastChannel | null = null;
  private peersMap = new Map<string, MeshPeer>();
  private listeners = new Set<(peers: MeshPeer[]) => void>();
  private myId = `inspector-${Math.random().toString(36).slice(2, 8)}`;
  private myName = "Field Inspector";
  private bluetoothDevice: unknown | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.channel = new BroadcastChannel("fieldwright-mesh-p2p");
        this.channel.onmessage = (event: MessageEvent<MeshMessage>) => {
          this.handleMeshMessage(event.data);
        };
        setInterval(() => {
          this.broadcast({
            type: "PEER_PING",
            senderId: this.myId,
            senderName: this.myName,
            timestamp: new Date().toISOString(),
          });
        }, 8000);
      } catch {
        // BroadcastChannel not supported in some test envs
      }
    }
  }

  public setInspectorName(name: string) {
    this.myName = name;
  }

  public getMyId(): string {
    return this.myId;
  }

  public subscribe(cb: (peers: MeshPeer[]) => void): () => void {
    this.listeners.add(cb);
    cb(Array.from(this.peersMap.values()));
    return () => {
      this.listeners.delete(cb);
    };
  }

  private notify() {
    const list = Array.from(this.peersMap.values());
    for (const cb of this.listeners) {
      cb(list);
    }
  }

  public broadcast(msg: MeshMessage) {
    try {
      this.channel?.postMessage(msg);
    } catch {
      // ignore
    }
  }

  private handleMeshMessage(msg: MeshMessage) {
    if (msg.senderId === this.myId) return;
    const existing = this.peersMap.get(msg.senderId) ?? {
      id: msg.senderId,
      name: msg.senderName || `Crew Peer ${msg.senderId.slice(0, 4)}`,
      role: "Field Inspector",
      lastSeen: new Date().toISOString(),
      packetsSynced: 0,
    };

    existing.lastSeen = new Date().toISOString();
    existing.name = msg.senderName || existing.name;

    if (msg.type === "PACKET_SYNC" && msg.payload) {
      existing.packetsSynced += 1;
      try {
        const state = useField.getState();
        const packet = msg.payload as { jobId: string; merkle: string };
        if (packet && packet.jobId) {
          const exists = state.packets.some((p) => p.merkle === packet.merkle);
          if (!exists) {
            state.packets.push(packet as any);
          }
        }
      } catch {
        // ignore
      }
    }

    this.peersMap.set(msg.senderId, existing);
    this.notify();
  }

  public async connectBluetoothMesh(): Promise<{ success: boolean; peerName: string; message: string }> {
    if (typeof navigator === "undefined") {
      return { success: false, peerName: "", message: "Browser environment required." };
    }

    const nav = navigator as Navigator & {
      bluetooth?: {
        requestDevice?: (opts: unknown) => Promise<unknown>;
      };
    };

    if (nav.bluetooth?.requestDevice) {
      try {
        const device = await nav.bluetooth.requestDevice({
          acceptAllDevices: true,
          optionalServices: ["0000ffe0-0000-1000-8000-00805f9b34fb"],
        });
        this.bluetoothDevice = device;
        const devName = (device as { name?: string }).name || "Fieldwright Mesh Node";
        const peerId = `bt-${Math.random().toString(36).slice(2, 8)}`;
        this.peersMap.set(peerId, {
          id: peerId,
          name: `${devName} (BLE)`,
          role: "Paired BLE device",
          lastSeen: new Date().toISOString(),
          rssi: undefined,
          packetsSynced: 0,
        });
        this.notify();
        return {
          success: true,
          peerName: devName,
          message: `Paired with ${devName} over Bluetooth. Packet transfer over BLE is not implemented yet; open tabs on this device sync over BroadcastChannel.`,
        };
      } catch (err: any) {
        if (err?.name === "NotFoundError" || err?.message?.includes("User cancelled")) {
          return { success: false, peerName: "", message: "Bluetooth device pairing cancelled by user." };
        }
      }
    }

    // No simulated peers: report honestly when Web Bluetooth is unavailable or pairing failed.
    return {
      success: false,
      peerName: "",
      message: nav.bluetooth?.requestDevice
        ? "Bluetooth pairing failed. No mesh peer connected."
        : "Web Bluetooth is not available in this browser. No mesh peer connected.",
    };
  }

  public syncOutboxToMesh() {
    const state = useField.getState();
    const queuedPackets = state.packets;
    for (const packet of queuedPackets) {
      this.broadcast({
        type: "PACKET_SYNC",
        senderId: this.myId,
        senderName: this.myName,
        timestamp: new Date().toISOString(),
        payload: packet,
      });
    }
    return queuedPackets.length;
  }
}

export const meshSync = new MeshSyncManager();
