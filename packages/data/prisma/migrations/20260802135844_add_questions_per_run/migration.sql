-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_quiz" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'pt-BR',
    "defaultTimeSec" INTEGER NOT NULL DEFAULT 20,
    "defaultPoints" INTEGER NOT NULL DEFAULT 100,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "shuffleQuestions" BOOLEAN NOT NULL DEFAULT true,
    "shuffleOptions" BOOLEAN NOT NULL DEFAULT true,
    "questionsPerRun" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_quiz" ("createdAt", "defaultPoints", "defaultTimeSec", "id", "isActive", "language", "shuffleOptions", "shuffleQuestions", "title", "updatedAt") SELECT "createdAt", "defaultPoints", "defaultTimeSec", "id", "isActive", "language", "shuffleOptions", "shuffleQuestions", "title", "updatedAt" FROM "quiz";
DROP TABLE "quiz";
ALTER TABLE "new_quiz" RENAME TO "quiz";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
