import { prisma } from "@/lib/prisma";
import { emptyRoomState, type SharedPlaybackState } from "@/types/room";

/** Characters that are easy to read/say over voice chat */
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 4;

/** Rooms expire after 72h of inactivity */
export const ROOM_TTL_MS = 72 * 60 * 60 * 1000;

export function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function serializeState(raw: unknown): SharedPlaybackState {
  return { ...emptyRoomState(), ...(raw as SharedPlaybackState) };
}

/**
 * Delete the room if it has been inactive past the TTL.
 * Returns true if the room was expired and removed.
 */
export async function expireIfStale(room: RoomRecord): Promise<boolean> {
  const staleBefore = new Date(Date.now() - ROOM_TTL_MS);
  if (room.lastActiveAt >= staleBefore) return false;
  const memory = await temporaryRooms();
  if (memory) {
    const latest = memory.get(room.code);
    if (latest?.id === room.id && latest.lastActiveAt < staleBefore)
      return memory.delete(room.code);
    return false;
  }
  const roomId = room.id;
  const result = await prisma.room.deleteMany({
    where: { id: roomId, lastActiveAt: { lt: staleBefore } },
  });
  return result.count > 0;
}

type RoomRecord = {
  id: string;
  code: string;
  hostMemberId: string;
  lastActiveAt: Date;
  rev: number;
  state: unknown;
  members: { memberId: string; name: string | null }[];
  temporary?: boolean;
};

type TemporaryRooms = Map<string, RoomRecord>;
const runtime = globalThis as typeof globalThis & {
  loopDevelopmentRooms?: Promise<TemporaryRooms | null>;
};

// Pin the development backend for this process so different routes and hot
// reloads cannot split listeners across separate copies of the same room.
async function chooseDevelopmentBackend(): Promise<TemporaryRooms | null> {
  if (process.env.DATABASE_URL) {
    try {
      await prisma.room.findFirst({ select: { id: true } });
      return null;
    } catch (error) {
      const code = (error as { code?: string }).code ?? "";
      if (
        !/^(P100[0-3]|P101[017]|P202[14]|P6008|28P01|3D000|ECONNREFUSED|ENOTFOUND|ETIMEDOUT)$/.test(
          code,
        ) &&
        !/ENOTFOUND|tenant(?: or |\/)user .*not found|tenant or user not found|connection (?:refused|terminated|timed out)|failed to connect|password authentication failed|getaddrinfo/i.test(
          String(error),
        )
      )
        throw error;
    }
  }
  console.warn(
    "[Loop] Database unavailable. Development rooms are temporary and reset on server restart.",
  );
  return new Map();
}

function temporaryRooms() {
  if (process.env.NODE_ENV !== "development") return null;
  return (runtime.loopDevelopmentRooms ??= chooseDevelopmentBackend().catch(
    (error) => {
      delete runtime.loopDevelopmentRooms;
      throw error;
    },
  ));
}

export async function createRoom(
  code: string,
  hostMemberId: string,
  name: string | null,
): Promise<RoomRecord> {
  const memory = await temporaryRooms();
  const host = { memberId: hostMemberId, name };
  if (!memory)
    return prisma.room.create({
      data: {
        code,
        hostMemberId,
        state: emptyRoomState() as unknown as object,
        members: { create: host },
      },
      include: { members: true },
    });
  for (const [key, row] of memory) {
    if (Date.now() - row.lastActiveAt.getTime() > ROOM_TTL_MS)
      memory.delete(key);
  }
  if (memory.has(code))
    throw Object.assign(new Error("Duplicate code"), { code: "P2002" });
  const room = {
    id: crypto.randomUUID(),
    code,
    hostMemberId,
    lastActiveAt: new Date(),
    rev: 0,
    state: emptyRoomState(),
    members: [host],
    temporary: true,
  };
  memory.set(code, room);
  return room;
}

export async function readRoom(code: string): Promise<RoomRecord | null> {
  const memory = await temporaryRooms();
  const key = code.toUpperCase();
  if (memory) return memory.get(key) ?? null;
  return prisma.room.findUnique({
    where: { code: key },
    include: { members: { orderBy: { joinedAt: "asc" } } },
  });
}

export async function addMember(
  room: RoomRecord,
  memberId: string,
  name: string | null,
) {
  const memory = await temporaryRooms();
  if (memory) {
    const latest = memory.get(room.code);
    if (!latest || latest.id !== room.id) throw new Error("Room expired");
    const members = latest.members.filter((m) => m.memberId !== memberId);
    members.push({ memberId, name });
    const updated = { ...latest, members, lastActiveAt: new Date() };
    memory.set(room.code, updated);
    return updated;
  }
  return prisma.room.update({
    where: { id: room.id },
    data: {
      lastActiveAt: new Date(),
      members: {
        upsert: {
          where: { roomId_memberId: { roomId: room.id, memberId } },
          update: { name },
          create: { memberId, name },
        },
      },
    },
    include: { members: { orderBy: { joinedAt: "asc" } } },
  });
}

export async function removeMember(room: RoomRecord, memberId: string) {
  const memory = await temporaryRooms();
  if (memory) {
    const latest = memory.get(room.code);
    if (latest?.id === room.id) {
      memory.set(room.code, {
        ...latest,
        members: latest.members.filter((m) => m.memberId !== memberId),
      });
    }
    return;
  }
  await prisma.roomMember.deleteMany({ where: { roomId: room.id, memberId } });
}

export async function writeState(room: RoomRecord, state: SharedPlaybackState) {
  const memory = await temporaryRooms();
  if (memory) {
    const latest = memory.get(room.code);
    if (latest?.id !== room.id || latest.rev !== room.rev) return false;
    memory.set(room.code, {
      ...latest,
      rev: state.rev,
      state,
      lastActiveAt: new Date(),
    });
    return true;
  }
  const result = await prisma.room.updateMany({
    where: { id: room.id, rev: room.rev },
    data: {
      state: state as unknown as object,
      rev: { increment: 1 },
      lastActiveAt: new Date(),
    },
  });
  return result.count > 0;
}

export function snapshot(room: RoomRecord) {
  return {
    room: {
      code: room.code,
      hostMemberId: room.hostMemberId,
      temporary: room.temporary,
    },
    members: room.members.map(({ memberId, name }) => ({ memberId, name })),
    state: serializeState(room.state),
  };
}
