import { MigrationInterface, QueryRunner } from "typeorm";

export class CreatePointPaymentQrSchemaMigration1789552654428 implements MigrationInterface {
    name = 'CreatePointPaymentQrSchemaMigration1789552654428'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE \`point_payment_qr_tbl\` (\`id_column\` varchar(36) NOT NULL, \`slug_column\` varchar(255) NOT NULL, \`created_at_column\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updated_at_column\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), \`deleted_at_column\` datetime(6) NULL, \`created_by_column\` varchar(255) NULL, \`code_column\` varchar(255) NOT NULL, \`amount_column\` int NOT NULL, \`status_column\` varchar(255) NOT NULL DEFAULT 'initiate', \`paid_at_column\` timestamp NULL, \`order_column\` varchar(36) NULL, \`payment_column\` varchar(36) NULL, \`paid_by_column\` varchar(36) NULL, UNIQUE INDEX \`IDX_02b74e8cbb64f94d4a3e0271aa\` (\`slug_column\`), UNIQUE INDEX \`IDX_05132563d7cbf7ec2e47387865\` (\`code_column\`), UNIQUE INDEX \`REL_a37f7e698d6de777417d60e96a\` (\`payment_column\`), PRIMARY KEY (\`id_column\`)) ENGINE=InnoDB`);
        await queryRunner.query(`ALTER TABLE \`point_payment_qr_tbl\` ADD CONSTRAINT \`FK_0826cc12d5902838dc41239516f\` FOREIGN KEY (\`order_column\`) REFERENCES \`order_tbl\`(\`id_column\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`point_payment_qr_tbl\` ADD CONSTRAINT \`FK_a37f7e698d6de777417d60e96a1\` FOREIGN KEY (\`payment_column\`) REFERENCES \`payment_tbl\`(\`id_column\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`point_payment_qr_tbl\` ADD CONSTRAINT \`FK_980fe6eff50960acc2054615878\` FOREIGN KEY (\`paid_by_column\`) REFERENCES \`user_tbl\`(\`id_column\`) ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`point_payment_qr_tbl\` DROP FOREIGN KEY \`FK_980fe6eff50960acc2054615878\``);
        await queryRunner.query(`ALTER TABLE \`point_payment_qr_tbl\` DROP FOREIGN KEY \`FK_a37f7e698d6de777417d60e96a1\``);
        await queryRunner.query(`ALTER TABLE \`point_payment_qr_tbl\` DROP FOREIGN KEY \`FK_0826cc12d5902838dc41239516f\``);
        await queryRunner.query(`DROP INDEX \`REL_a37f7e698d6de777417d60e96a\` ON \`point_payment_qr_tbl\``);
        await queryRunner.query(`DROP INDEX \`IDX_05132563d7cbf7ec2e47387865\` ON \`point_payment_qr_tbl\``);
        await queryRunner.query(`DROP INDEX \`IDX_02b74e8cbb64f94d4a3e0271aa\` ON \`point_payment_qr_tbl\``);
        await queryRunner.query(`DROP TABLE \`point_payment_qr_tbl\``);
    }

}
