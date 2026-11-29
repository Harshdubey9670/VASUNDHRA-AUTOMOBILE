import React, { useEffect, useState, useCallback } from 'react';
import {
  Users,
  UserPlus,
  Shield,
  Edit2,
  Lock,
  Unlock,
  CheckCircle2,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { Alert } from '../../components/ui/Alert';
import { Modal } from '../../components/ui/Modal';
import {
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
} from '../../components/ui/Table';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import {
  listUsersApi,
  createUserApi,
  updateUserApi,
  updateUserStatusApi,
  updateUserRoleApi,
  ApiError,
} from '../../services/api';
import type { UserSummary, UserRole, UserStatus } from '@autodesk/shared-types';

export const UserManagementPage: React.FC = () => {
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserSummary | null>(null);

  // Add User Form State
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [addRole, setAddRole] = useState<'MANAGER' | 'STAFF'>('STAFF');
  const [addPassword, setAddPassword] = useState('');
  const [addBranch, setAddBranch] = useState('Sultanpur Central');
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);

  // Edit User Form State
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editBranch, setEditBranch] = useState('');
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);

  // Role Form State
  const [selectedRole, setSelectedRole] = useState<'MANAGER' | 'STAFF'>('STAFF');
  const [isSubmittingRole, setIsSubmittingRole] = useState(false);

  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await listUsersApi(1, 50, search);
      setUsers(res.users);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Failed to fetch dealership users.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingAdd(true);
    setError(null);
    try {
      await createUserApi({
        name: addName,
        email: addEmail,
        phone: addPhone,
        role: addRole,
        password: addPassword,
        branch: addBranch,
      });
      setSuccess(`User '${addName}' created successfully.`);
      setIsAddModalOpen(false);
      setAddName('');
      setAddEmail('');
      setAddPhone('');
      setAddPassword('');
      await loadUsers();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Failed to create user.');
      }
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  const handleEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setIsSubmittingEdit(true);
    setError(null);
    try {
      await updateUserApi(selectedUser.id, {
        name: editName,
        phone: editPhone,
        branch: editBranch,
      });
      setSuccess(`Profile for '${editName}' updated.`);
      setIsEditModalOpen(false);
      await loadUsers();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Failed to update user.');
      }
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const handleToggleStatus = async (user: UserSummary) => {
    setError(null);
    const newStatus: UserStatus = user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    try {
      await updateUserStatusApi(user.id, { status: newStatus });
      setSuccess(`User status changed to ${newStatus}.`);
      await loadUsers();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Failed to change user status.');
      }
    }
  };

  const handleChangeRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setIsSubmittingRole(true);
    setError(null);
    try {
      await updateUserRoleApi(selectedUser.id, { role: selectedRole });
      setSuccess(`User role updated to ${selectedRole}.`);
      setIsRoleModalOpen(false);
      await loadUsers();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Failed to update role.');
      }
    } finally {
      setIsSubmittingRole(false);
    }
  };

  const openEditModal = (user: UserSummary) => {
    setSelectedUser(user);
    setEditName(user.name);
    setEditPhone(user.phone);
    setEditBranch(user.branch);
    setIsEditModalOpen(true);
  };

  const openRoleModal = (user: UserSummary) => {
    setSelectedUser(user);
    setSelectedRole(user.role === 'ADMIN' ? 'MANAGER' : (user.role as 'MANAGER' | 'STAFF'));
    setIsRoleModalOpen(true);
  };

  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case 'ADMIN':
        return (
          <Badge variant="neutral" dot>
            ADMIN (Owner)
          </Badge>
        );
      case 'MANAGER':
        return (
          <Badge variant="info" dot>
            MANAGER
          </Badge>
        );
      case 'STAFF':
        return <Badge variant="neutral">STAFF</Badge>;
    }
  };

  const getStatusBadge = (status: UserStatus) => {
    switch (status) {
      case 'ACTIVE':
        return (
          <Badge variant="success" size="sm">
            ACTIVE
          </Badge>
        );
      case 'INACTIVE':
        return (
          <Badge variant="neutral" size="sm">
            INACTIVE
          </Badge>
        );
      case 'LOCKED':
        return (
          <Badge variant="error" size="sm">
            LOCKED
          </Badge>
        );
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-5 h-5 text-brand-600 dark:text-brand-400" />
            Dealership User Administration
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage staff credentials, role-based authorizations, and account states (Sultanpur
            Branch)
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={loadUsers}
            isLoading={isLoading}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsAddModalOpen(true)}
            leftIcon={<UserPlus className="w-4 h-4" />}
          >
            Add Staff Member
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}
      {success && (
        <Alert variant="success" onClose={() => setSuccess(null)}>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{success}</span>
          </div>
        </Alert>
      )}

      {/* Search Bar */}
      <div className="max-w-md">
        <Input
          placeholder="Search by name, email, or mobile..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="w-4 h-4 text-slate-400" />}
        />
      </div>

      {/* User Table */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Authorized Dealership Personnel</CardTitle>
            <Badge variant="neutral">2–3 Active Staff Limit</Badge>
          </div>
          <CardDescription>
            ADMIN accounts hold full managerial scope. MANAGER and STAFF roles are restricted to
            operational modules.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="py-8 flex justify-center">
              <LoadingSpinner size="md" label="Loading users..." />
            </div>
          ) : users.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">No users found.</p>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>User Details</TableHeaderCell>
                  <TableHeaderCell>Role</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Last Login</TableHeaderCell>
                  <TableHeaderCell className="text-right">Actions</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {u.name}
                        </div>
                        <div className="text-[11px] text-slate-500">{u.email}</div>
                        <div className="text-[11px] text-slate-400">Phone: {u.phone}</div>
                      </div>
                    </TableCell>
                    <TableCell>{getRoleBadge(u.role)}</TableCell>
                    <TableCell>{getStatusBadge(u.status)}</TableCell>
                    <TableCell className="text-xs text-slate-500">
                      {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never logged in'}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditModal(u)}
                          title="Edit Profile"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>

                        {u.role !== 'ADMIN' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openRoleModal(u)}
                            title="Change Role"
                          >
                            <Shield className="w-3.5 h-3.5 text-blue-600" />
                          </Button>
                        )}

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleToggleStatus(u)}
                          title={u.status === 'ACTIVE' ? 'Deactivate User' : 'Activate User'}
                          className={u.status === 'ACTIVE' ? 'text-amber-600' : 'text-emerald-600'}
                        >
                          {u.status === 'ACTIVE' ? (
                            <Lock className="w-3.5 h-3.5" />
                          ) : (
                            <Unlock className="w-3.5 h-3.5" />
                          )}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Add User Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Add Dealership Staff Member"
        description="Creates an authorized account for Sultanpur dealership operations"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setIsAddModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleCreateUser}
              isLoading={isSubmittingAdd}
            >
              Create Account
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
          <Input
            label="Full Name"
            placeholder="e.g. Amit Sharma"
            value={addName}
            onChange={(e) => setAddName(e.target.value)}
            required
          />

          <Input
            label="Email Address"
            type="email"
            placeholder="amit.sharma@autodesk-sultanpur.in"
            value={addEmail}
            onChange={(e) => setAddEmail(e.target.value)}
            required
          />

          <Input
            label="Mobile Phone"
            placeholder="9876543210"
            value={addPhone}
            onChange={(e) => setAddPhone(e.target.value)}
            helperText="10-digit Indian mobile number"
            required
          />

          <div className="space-y-1">
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Role Assignment <span className="text-red-500">*</span>
            </label>
            <select
              value={addRole}
              onChange={(e) => setAddRole(e.target.value as 'MANAGER' | 'STAFF')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="STAFF">STAFF (Operational, Customer Registration, Sales)</option>
              <option value="MANAGER">MANAGER (Inventory, Approvals, Financing)</option>
            </select>
          </div>

          <Input
            label="Initial Password"
            type="password"
            placeholder="At least 8 chars with uppercase, lowercase, digit & symbol"
            value={addPassword}
            onChange={(e) => setAddPassword(e.target.value)}
            required
          />

          <Input
            label="Branch Designation"
            value={addBranch}
            onChange={(e) => setAddBranch(e.target.value)}
            required
          />
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title="Edit User Profile"
        description="Update profile details for dealership staff"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setIsEditModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleEditUser}
              isLoading={isSubmittingEdit}
            >
              Save Changes
            </Button>
          </>
        }
      >
        <form onSubmit={handleEditUser} className="space-y-3 text-xs">
          <Input
            label="Full Name"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            required
          />
          <Input
            label="Mobile Phone"
            value={editPhone}
            onChange={(e) => setEditPhone(e.target.value)}
            required
          />
          <Input
            label="Branch"
            value={editBranch}
            onChange={(e) => setEditBranch(e.target.value)}
            required
          />
        </form>
      </Modal>

      {/* Role Change Modal */}
      <Modal
        isOpen={isRoleModalOpen}
        onClose={() => setIsRoleModalOpen(false)}
        title="Change Staff Role"
        description={`Update role permissions for ${selectedUser?.name}`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setIsRoleModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleChangeRole}
              isLoading={isSubmittingRole}
            >
              Update Role
            </Button>
          </>
        }
      >
        <form onSubmit={handleChangeRole} className="space-y-3 text-xs">
          <p className="text-slate-500">
            Updating a user&apos;s role will automatically revoke their active sessions so the new
            permissions take effect on their next login.
          </p>
          <div className="space-y-1">
            <label className="block font-semibold text-slate-700 dark:text-slate-300">
              Select Role
            </label>
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as 'MANAGER' | 'STAFF')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="STAFF">STAFF (Operations & Sales)</option>
              <option value="MANAGER">MANAGER (Approvals & Inventory Management)</option>
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
};
