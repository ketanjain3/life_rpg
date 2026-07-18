import { NextRequest, NextResponse } from 'next/server';
import { readBackup, writeStore } from '@/lib/journal';
import { userEmailFromRequest } from '@/lib/userData';

export async function POST(req: NextRequest) {
  try {
    const user = userEmailFromRequest(req);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Not authenticated' }, { status: 401 });
    }

    const body = await req.json();
    const { backupFile } = body;

    if (!backupFile || typeof backupFile !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Invalid backup file parameter' },
        { status: 400 }
      );
    }

    const store = await readBackup(user, backupFile);
    await writeStore(user, store);

    return NextResponse.json({
      success: true,
      store,
    });
  } catch (error) {
    console.error('Error restoring backup:', error);
    const message = error instanceof Error ? error.message : 'Failed to restore backup';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
