import { NextRequest, NextResponse } from 'next/server';
import { readBackup, writeStore } from '@/lib/journal';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { backupFile } = body;

    if (!backupFile || typeof backupFile !== 'string') {
      return NextResponse.json(
        { success: false, error: 'Invalid backup file parameter' },
        { status: 400 }
      );
    }

    const store = await readBackup(backupFile);
    await writeStore(store);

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
