import { NextRequest, NextResponse } from 'next/server';
import { readGamificationStore, writeGamificationStore } from '@/lib/gamificationStore';
import { computeLevel } from '@/lib/gamification';
import { userEmailFromRequest } from '@/lib/userData';

function unauthenticated() {
  return NextResponse.json({ success: false, error: 'Not authenticated' }, { status: 401 });
}

export async function GET(req: NextRequest) {
  try {
    const user = userEmailFromRequest(req);
    if (!user) return unauthenticated();

    const store = await readGamificationStore(user);
    return NextResponse.json({ success: true, level: computeLevel(store.totalXp) });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

// Idempotent XP grant: the same rewardKey only ever pays out once, so the
// client can call this freely (e.g. on every autosave tick) without risking
// double credit on retries or reloads.
export async function POST(req: NextRequest) {
  try {
    const user = userEmailFromRequest(req);
    if (!user) return unauthenticated();

    const body = await req.json();
    const rewardKey: string = body.rewardKey;
    const xp: number = body.xp;
    if (!rewardKey || typeof rewardKey !== 'string' || typeof xp !== 'number' || xp <= 0) {
      return NextResponse.json({ success: false, error: 'Invalid reward' }, { status: 400 });
    }

    const store = await readGamificationStore(user);
    const previousLevel = computeLevel(store.totalXp).level;

    if (store.claimedRewards.includes(rewardKey)) {
      return NextResponse.json({ success: true, applied: false, level: computeLevel(store.totalXp) });
    }

    const updated = { totalXp: store.totalXp + xp, claimedRewards: [...store.claimedRewards, rewardKey] };
    await writeGamificationStore(user, updated);
    const level = computeLevel(updated.totalXp);

    return NextResponse.json({
      success: true,
      applied: true,
      level,
      leveledUp: level.level > previousLevel,
      previousLevel,
    });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
