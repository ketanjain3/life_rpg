import { NextRequest, NextResponse } from 'next/server';
import { readHistoryFile, writeHistoryFile } from '@/lib/journal';
import { userEmailFromRequest } from '@/lib/userData';

function unauthenticated() {
  return NextResponse.json({ success: false, error: 'Not authenticated' }, { status: 401 });
}

export async function GET(req: NextRequest) {
  try {
    const user = userEmailFromRequest(req);
    if (!user) return unauthenticated();

    const history = await readHistoryFile(user);
    return NextResponse.json({
      success: true,
      history,
    });
  } catch (error) {
    console.error('Error reading history:', error);
    const message = error instanceof Error ? error.message : 'Failed to read history';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = userEmailFromRequest(req);
    if (!user) return unauthenticated();

    const body = await req.json();
    const { history } = body;

    if (!history || !Array.isArray(history)) {
      return NextResponse.json(
        { success: false, error: 'Invalid history data' },
        { status: 400 }
      );
    }

    await writeHistoryFile(user, history);

    return NextResponse.json({
      success: true,
      history,
    });
  } catch (error) {
    console.error('Error saving history:', error);
    const message = error instanceof Error ? error.message : 'Failed to save history';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
