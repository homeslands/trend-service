import { MigrationInterface, QueryRunner } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { getRandomString } from 'src/helper';

// Add authorities for bulk lock and bulk delete menu items
// (PATCH /menu-item/bulk/lock, DELETE /menu-item/bulk) to the existing
// MENU_MANAGEMENT group, next to ADD_MENU_ITEM, EDIT_MENU_ITEM, DELETE_MENU_ITEM,
// so they can be toggled per role on the role detail page.
// Super admin is granted every authority by RoleScheduler on boot.
export class AddBulkMenuItemAuthorities1795408639648
  implements MigrationInterface
{
  name = 'AddBulkMenuItemAuthorities1795408639648';

  private readonly AUTHORITY_GROUP_TABLE = 'authority_group_tbl';
  private readonly AUTHORITY_TABLE = 'authority_tbl';
  private readonly PERMISSION_TABLE = 'permission_tbl';

  private readonly AUTHORITY_GROUP = {
    code: 'MENU_MANAGEMENT',
    // Same name as public/json/authorities.json
    name: 'Quản lý thưc đơn',
  };
  private readonly AUTHORITIES = [
    { code: 'BULK_LOCK_MENU_ITEM', name: 'Khóa nhiều món' },
    { code: 'BULK_DELETE_MENU_ITEM', name: 'Xóa nhiều món' },
  ];

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Reuse the MENU_MANAGEMENT group. It only misses on a new database, where
    // groups are seeded from authorities.json after the app boots: create it then.
    // AuthorityGroupScheduler skips existing codes and AuthorityScheduler adds
    // the other menu management authorities to it later.
    let groupId = await this.getIdByCode(
      queryRunner,
      this.AUTHORITY_GROUP_TABLE,
      this.AUTHORITY_GROUP.code,
    );
    if (!groupId) {
      groupId = uuidv4();
      await queryRunner.query(
        `INSERT INTO ${this.AUTHORITY_GROUP_TABLE} (id_column, slug_column, name_column, code_column) VALUES (?, ?, ?, ?)`,
        [
          groupId,
          getRandomString(),
          this.AUTHORITY_GROUP.name,
          this.AUTHORITY_GROUP.code,
        ],
      );
    }

    for (const authority of this.AUTHORITIES) {
      const authorityId = await this.getIdByCode(
        queryRunner,
        this.AUTHORITY_TABLE,
        authority.code,
      );
      if (authorityId) continue;

      await queryRunner.query(
        `INSERT INTO ${this.AUTHORITY_TABLE} (id_column, slug_column, name_column, code_column, authority_group_column) VALUES (?, ?, ?, ?, ?)`,
        [uuidv4(), getRandomString(), authority.name, authority.code, groupId],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const authority of this.AUTHORITIES) {
      const authorityId = await this.getIdByCode(
        queryRunner,
        this.AUTHORITY_TABLE,
        authority.code,
      );
      if (!authorityId) continue;

      // Remove the toggles granted to roles first (foreign key to authority)
      await queryRunner.query(
        `DELETE FROM ${this.PERMISSION_TABLE} WHERE authority_column = ?`,
        [authorityId],
      );
      await queryRunner.query(
        `DELETE FROM ${this.AUTHORITY_TABLE} WHERE id_column = ?`,
        [authorityId],
      );
    }
    // Keep the group: the other menu management authorities still belong to it
  }

  // No deleted_at filter: code_column is unique even for soft-deleted rows
  private async getIdByCode(
    queryRunner: QueryRunner,
    table: string,
    code: string,
  ): Promise<string | null> {
    const rows: { id: string }[] = await queryRunner.query(
      `SELECT id_column AS id FROM ${table} WHERE code_column = ? LIMIT 1`,
      [code],
    );
    return rows[0]?.id ?? null;
  }
}
