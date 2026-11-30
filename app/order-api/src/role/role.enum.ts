export enum RoleEnum {
  Customer = 'CUSTOMER',
  Staff = 'STAFF',
  // Same as Staff but cannot take cash or credit card payments
  Waiter = 'WAITER',
  Chef = 'CHEF',
  Manager = 'MANAGER',
  Admin = 'ADMIN',
  SuperAdmin = 'SUPER_ADMIN',
}
