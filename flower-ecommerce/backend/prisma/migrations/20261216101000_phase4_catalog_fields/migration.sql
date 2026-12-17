-- AlterTable
ALTER TABLE `Product` ADD COLUMN `seoDescription` VARCHAR(320) NULL,
    ADD COLUMN `seoTitle` VARCHAR(190) NULL,
    ADD COLUMN `sku` VARCHAR(80) NULL;

-- AlterTable
ALTER TABLE `ProductVariant` ADD COLUMN `description` VARCHAR(500) NULL;

-- AlterTable
ALTER TABLE `StockMovement` ADD COLUMN `onHandBefore` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `reservedBefore` INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX `Product_sku_key` ON `Product`(`sku`);
