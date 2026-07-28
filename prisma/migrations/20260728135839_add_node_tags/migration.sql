-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Node" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT '',
    "tags" TEXT NOT NULL DEFAULT '',
    "dueDate" DATETIME,
    "icon" TEXT NOT NULL DEFAULT '',
    "posX" REAL NOT NULL DEFAULT 0,
    "posY" REAL NOT NULL DEFAULT 0,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "memberOfTabId" TEXT,
    CONSTRAINT "Node_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Node_memberOfTabId_fkey" FOREIGN KEY ("memberOfTabId") REFERENCES "Tab" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Node" ("category", "completedAt", "createdAt", "dueDate", "icon", "id", "memberOfTabId", "notes", "posX", "posY", "title", "updatedAt", "userId") SELECT "category", "completedAt", "createdAt", "dueDate", "icon", "id", "memberOfTabId", "notes", "posX", "posY", "title", "updatedAt", "userId" FROM "Node";
DROP TABLE "Node";
ALTER TABLE "new_Node" RENAME TO "Node";
CREATE INDEX "Node_userId_idx" ON "Node"("userId");
CREATE INDEX "Node_memberOfTabId_idx" ON "Node"("memberOfTabId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
