import { NextRequest, NextResponse } from 'next/server';
import { readPatternStore, writePatternStore } from '@/lib/patterns';
import { userEmailFromRequest } from '@/lib/userData';

function unauthenticated() {
  return NextResponse.json({ success: false, error: 'Not authenticated' }, { status: 401 });
}

export async function GET(req: NextRequest) {
  try {
    const user = userEmailFromRequest(req);
    if (!user) return unauthenticated();

    const store = await readPatternStore(user);
    return NextResponse.json({ success: true, store });
  } catch (error) {
    console.error('Error reading patterns:', error);
    const message = error instanceof Error ? error.message : 'Failed to read pattern store';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = userEmailFromRequest(req);
    if (!user) return unauthenticated();

    const body = await req.json();
    const { store } = body;

    if (!store || !Array.isArray(store.patterns)) {
      return NextResponse.json(
        { success: false, error: 'Invalid pattern store data' },
        { status: 400 }
      );
    }

    await writePatternStore(user, store);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error saving patterns:', error);
    const message = error instanceof Error ? error.message : 'Failed to save pattern store';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
