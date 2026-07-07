import { NextRequest, NextResponse } from 'next/server';
import {
  readStore,
  writeStore,
  createBackup,
  getBackupsList,
  storeExists,
} from '@/lib/journal';

export async function GET() {
  try {
    const existedBefore = await storeExists();
    const store = await readStore();
    const backups = await getBackupsList();

    return NextResponse.json({
      success: true,
      store,
      backups,
      migrated: !existedBefore,
    });
  } catch (error) {
    console.error('Error reading journal:', error);
    const message = error instanceof Error ? error.message : 'Failed to read journal store';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { store, createBackupFlag } = body;

    if (!store || !Array.isArray(store.goals)) {
      return NextResponse.json(
        { success: false, error: 'Invalid journal store data' },
        { status: 400 }
      );
    }

    await writeStore(store);

    let backupName = '';
    if (createBackupFlag !== false) {
      backupName = await createBackup(store);
    }

    const backups = await getBackupsList();

    return NextResponse.json({
      success: true,
      backupName,
      backups,
    });
  } catch (error) {
    console.error('Error saving journal:', error);
    const message = error instanceof Error ? error.message : 'Failed to save journal store';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
