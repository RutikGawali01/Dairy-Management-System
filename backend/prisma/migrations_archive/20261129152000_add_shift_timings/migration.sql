-- AlterTable
ALTER TABLE "Admin" ADD COLUMN     "eveningShiftEnd" TEXT NOT NULL DEFAULT '21:00',
ADD COLUMN     "eveningShiftStart" TEXT NOT NULL DEFAULT '16:00',
ADD COLUMN     "morningShiftEnd" TEXT NOT NULL DEFAULT '12:00',
ADD COLUMN     "morningShiftStart" TEXT NOT NULL DEFAULT '06:00';
