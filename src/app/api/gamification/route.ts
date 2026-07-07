import { NextResponse } from 'next/server';
import { readGamificationStore, writeGamificationStore } from '@/lib/gamificationStore';
import { computeLevel } from '@/lib/gamification';

export async function GET() {
  try {
    const store = await readGamificationStore();
    return NextResponse.json({ success: true, level: computeLevel(store.totalXp) });
  } catch (err) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}

// Idempotent XP grant: the same rewardKey only ever pays out once, so the
// client can call this freely (e.g. on every autosave tick) without risking
// double credit on retries or reloads.
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const rewardKey: string = body.rewardKey;
    const xp: number = body.xp;
    if (!rewardKey || typeof rewardKey !== 'string' || typeof xp !== 'number' || xp <= 0) {
      return NextResponse.json({ success: false, error: 'Invalid reward' }, { status: 400 });
    }

    const store = await readGamificationStore();
    const previousLevel = computeLevel(store.totalXp).level;

    if (store.claimedRewards.includes(rewardKey)) {
      return NextResponse.json({ success: true, applied: false, level: computeLevel(store.totalXp) });
    }

    const updated = { totalXp: store.totalXp + xp, claimedRewards: [...store.claimedRewards, rewardKey] };
    await writeGamificationStore(updated);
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
