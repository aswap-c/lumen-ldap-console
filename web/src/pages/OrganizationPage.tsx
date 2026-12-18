import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Building2,
  ChevronRight,
  FileText,
  KeyRound,
  LayoutDashboard,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  UsersRound,
} from 'lucide-react';
import { ApiError, api, errorMessage, hasErrorCode } from '../lib/api';
import { cx } from '../lib/format';
import { useAsyncData, useDocumentTitle } from '../lib/hooks';
import { useToast } from '../lib/toast';
import type { OUData, OUNode } from '../lib/types';
import { ouKindMeta, toneTile } from '../lib/visuals';
import { Button, buttonClassName } from '../components/Button';
import { Field, TextArea } from '../components/Inputs';
import {
  CopyButton,
  EmptyState,
  ErrorState,
  IconTile,
  InlineAlert,
  Skeleton,
} from '../components/Misc';
import { ConfirmDialog, Modal } from '../components/Modal';
import { CreateOuModal } from '../components/organization/CreateOuModal';
import {
  DepartmentPreview,
  GroupsPreview,
  ServicesPreview,
} from '../components/organization/NodePreviews';
import { PageHeader } from '../components/PageHeader';

interface FlatNode extends OUNode {
  parentDn: string;
  children: OUNode[];
}

function buildFlat(data: OUData | null): Map<string, FlatNode> {
  const map = new Map<string, FlatNode>();
  if (!data) return map;
  const root: FlatNode = {
    dn: data.root.dn,
    name: data.root.name,
    description: data.root.description ?? '',
    kind: 'root',
    parentDn: '',
    isSystem: true,
    counts: data.root.counts,
    children: data.tree ?? [],
  };
  map.set(root.dn, root);
  const walk = (nodes: OUNode[], parentDn: string) => {
    for (const node of nodes) {
      if (!node || !node.dn || map.has(node.dn)) continue;
      const enriched: FlatNode = {
        ...node,
        kind: node.kind || 'other',
        parentDn: node.parentDn || parentDn,
        children: node.children ?? [],
      };
      map.set(enriched.dn, enriched);
      walk(enriched.children, enriched.dn);
    }
  };
  walk(data.tree ?? [], data.baseDn || root.dn);
  return map;
}

function asFlat(node: OUNode | undefined, flat: Map<string, FlatNode>): FlatNode | undefined {
  if (!node) return undefined;
  return flat.get(node.dn);
}

/* ------------------------------------------------------------------ */
/*  Edit description modal                                             */
/* ------------------------------------------------------------------ */

function EditOuDescriptionModal({
  node,
  onClose,
  onSaved,
}: {
  node: FlatNode | null;
  onClose: () => void;
  onSaved: (ou: OUNode) => void;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!node) return;
    setValue(node.description ?? '');
    setError(null);
    setFieldError(null);
    setSaving(false);
  }, [node?.dn]);

  const handleSubmit = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (!node || saving) return;
    setError(null);
    setFieldError(null);
    if (value.trim().length > 500) {
      setFieldError('描述不能超过 500 个字符');
      return;
    }
    setSaving(true);
    try {
      const response = await api.patch<{ ou: OUNode }>(
        `/ous/${encodeURIComponent(node.dn)}`,
        { description: value.trim() },
      );
      onSaved(response.ou);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(node)}
      onClose={onClose}
      closable={!saving}
      size="md"
      icon={<IconTile icon={Pencil} tone="sky" />}
      title="编辑描述"
      description={`更新「${node?.name ?? ''}」的描述信息，保存后立即生效；留空将清除描述。`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving} className="w-full sm:w-auto">
            取消
          </Button>
          <Button
            type="submit"
            form="ou-description-form"
            loading={saving}
            icon={<Pencil className="h-4 w-4" strokeWidth={2} />}
            className="w-full sm:w-auto"
          >
            保存描述
          </Button>
        </>
      }
    >
      <form id="ou-description-form" onSubmit={handleSubmit} noValidate>
        {error ? (
          <InlineAlert tone="error" className="mb-4">
            {error}
          </InlineAlert>
        ) : null}
        <Field
          label="描述"
          htmlFor="ou-description"
          error={fieldError}
          hint="说明该节点的职责、范围或备注，最多 500 字；不会修改节点名称或 DN。"
        >
          <TextArea
            id="ou-description"
            data-autofocus
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              if (fieldError) setFieldError(null);
            }}
            placeholder="例如：负责平台研发与架构演进，包含前端、后端与 SRE 团队。"
            rows={4}
            maxLength={500}
            invalid={Boolean(fieldError)}
          />
        </Field>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/*  Root quick links                                                   */
/* ------------------------------------------------------------------ */

function RootQuickLinks({ data }: { data: OUData }) {
  const links = [
    {
      to: '/users',
      label: '用户',
      desc: '管理目录成员与访问组',
      count: data.root.counts.users,
      unit: '人',
      icon: Users,
      tone: 'iris' as const,
    },
    {
      to: '/groups',
      label: '用户组',
      desc: '组织团队与权限',
      count: data.root.counts.groups,
      unit: '个',
      icon: UsersRound,
      tone: 'emerald' as const,
    },
    {
      to: '/services',
      label: '服务账号',
      desc: '应用与自动化绑定',
      count: data.root.counts.services,
      unit: '个',
      icon: KeyRound,
      tone: 'amber' as const,
    },
    {
      to: data.usersBaseDn ? `/organization?node=${encodeURIComponent(data.usersBaseDn)}` : '/organization',
      label: '组织部门',
      desc: '浏览部门层级与成员',
      count: data.departments.length,
      unit: '个',
      icon: Building2,
      tone: 'sky' as const,
    },
  ];
  return (
    <section aria-label="快速入口">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <LayoutDashboard className="h-4 w-4 text-primary" strokeWidth={1.9} aria-hidden="true" />
          快速入口
        </h3>
        <span className="text-[11px] text-muted">根节点默认选中，可点击左侧任意节点查看详情</span>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {links.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              to={item.to}
              className="group flex items-center gap-3 rounded-[14px] border border-line bg-surface p-3.5 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[var(--shadow-md)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <IconTile icon={Icon} tone={item.tone} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium text-ink transition-colors group-hover:text-primary">
                  {item.label}
                </span>
                <span className="mt-0.5 block truncate text-[11.5px] text-muted">{item.desc}</span>
              </span>
              <span className="shrink-0 text-right">
                <span className="num block text-[17px] font-bold leading-none text-ink">{item.count}</span>
                <span className="mt-1 block text-[10px] text-muted">{item.unit}</span>
              </span>
              <ArrowUpRight
                className="h-3.5 w-3.5 shrink-0 text-muted/40 transition-colors group-hover:text-primary"
                strokeWidth={1.9}
                aria-hidden="true"
              />
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Departments list (when the users container is selected)            */
/* ------------------------------------------------------------------ */

function UsersNodeDepartments({
  node,
  flat,
  onSelectNode,
  onOpenCreate,
}: {
  node: FlatNode;
  flat: Map<string, FlatNode>;
  onSelectNode: (dn: string) => void;
  onOpenCreate: (parentDn?: string) => void;
}) {
  const departments = (node.children ?? [])
    .map((child) => asFlat(child, flat))
    .filter((child): child is FlatNode => Boolean(child));
  return (
    <section aria-label="部门一览">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <Building2 className="h-4 w-4 text-accent-ink" strokeWidth={1.9} aria-hidden="true" />
          部门一览
          <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-ink/[0.06] px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-2">
            {departments.length}
          </span>
        </h3>
        <span className="text-[11px] text-muted">点击部门查看成员与子部门</span>
      </div>
      {departments.length === 0 ? (
        <EmptyState
          compact
          title="还没有部门"
          description="在用户根目录下创建部门，让成员按团队归属到不同部门。"
          action={
            <Button size="sm" icon={<Plus className="h-3.5 w-3.5" strokeWidth={2.2} />} onClick={() => onOpenCreate(node.dn)}>
              新建部门
            </Button>
          }
        />
      ) : (
        <div className="mt-3 overflow-hidden rounded-[14px] border border-line bg-surface">
          <div className="divide-y divide-line/70">
            {departments.map((dept) => (
              <button
                key={dept.dn}
                type="button"
                onClick={() => onSelectNode(dept.dn)}
                className="group flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-ink/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
              >
                <IconTile icon={Building2} tone="sky" size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-medium text-ink transition-colors group-hover:text-primary">
                      {dept.name}
                    </span>
                    <span className="shrink-0 rounded-full bg-ink/[0.05] px-1.5 py-0.5 text-[9.5px] font-medium text-muted">
                      部门
                    </span>
                  </span>
                  <span className="mt-0.5 block truncate text-[11.5px] text-muted">
                    {dept.description || '暂无描述'}
                  </span>
                </span>
                <span className="shrink-0 text-[11.5px] text-muted">
                  <span className="num font-semibold text-ink-2">{dept.counts.users}</span> 人
                </span>
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 text-muted/50 transition-colors group-hover:text-primary"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Node detail                                                        */
/* ------------------------------------------------------------------ */

function NodeDetail({
  node,
  data,
  flat,
  loading,
  onSelectNode,
  onOpenCreate,
  onEditDescription,
  onDelete,
  onRefresh,
}: {
  node: FlatNode;
  data: OUData;
  flat: Map<string, FlatNode>;
  loading: boolean;
  onSelectNode: (dn: string) => void;
  onOpenCreate: (parentDn?: string) => void;
  onEditDescription: (node: FlatNode) => void;
  onDelete: (node: FlatNode) => void;
  onRefresh: () => void;
}) {
  const meta = ouKindMeta(node.kind);
  const Icon = meta.icon;
  const isRoot = node.kind === 'root';
  const isUsers = node.kind === 'users';
  const isGroups = node.kind === 'groups';
  const isServices = node.kind === 'services';
  const isDept = node.kind === 'department';

  const stats = useMemo(() => {
    if (isRoot) {
      return [
        { label: '用户账户', value: data.root.counts.users, icon: Users, tone: 'iris' as const },
        { label: '用户组', value: data.root.counts.groups, icon: UsersRound, tone: 'emerald' as const },
        { label: '服务账号', value: data.root.counts.services, icon: KeyRound, tone: 'amber' as const },
        { label: '组织部门', value: data.departments.length, icon: Building2, tone: 'sky' as const },
      ];
    }
    if (isUsers) {
      return [
        { label: '用户账户', value: node.counts.users, icon: Users, tone: 'iris' as const },
        { label: '组织部门', value: node.counts.ous, icon: Building2, tone: 'sky' as const },
      ];
    }
    if (isDept) {
      return [
        { label: '部门成员', value: node.counts.users, icon: Users, tone: 'iris' as const },
        { label: '子部门', value: node.counts.ous, icon: Building2, tone: 'sky' as const },
      ];
    }
    if (isGroups) {
      return [{ label: '用户组', value: node.counts.groups, icon: UsersRound, tone: 'emerald' as const }];
    }
    if (isServices) {
      return [{ label: '服务账号', value: node.counts.services, icon: KeyRound, tone: 'amber' as const }];
    }
    return [
      { label: '直属成员', value: node.counts.users, icon: Users, tone: 'iris' as const },
      { label: '子部门', value: node.counts.ous, icon: Building2, tone: 'sky' as const },
    ];
  }, [isRoot, isUsers, isDept, isGroups, isServices, node.counts, data.root.counts, data.departments.length]);

  let preview: ReactNode;
  if (isDept || (!isUsers && !isGroups && !isServices && !isRoot)) {
    preview = <DepartmentPreview key={node.dn} dn={node.dn} name={node.name} />;
  } else if (isGroups) {
    preview = <GroupsPreview key={node.dn} />;
  } else if (isServices) {
    preview = <ServicesPreview key={node.dn} />;
  } else if (isUsers) {
    preview = (
      <UsersNodeDepartments
        key={node.dn}
        node={node}
        flat={flat}
        onSelectNode={onSelectNode}
        onOpenCreate={onOpenCreate}
      />
    );
  } else {
    preview = <RootQuickLinks key={node.dn} data={data} />;
  }

  return (
    <section className="min-w-0 rounded-[22px] border border-line bg-surface shadow-[var(--shadow-sm)] lg:col-span-7">
      <div className="relative overflow-hidden rounded-t-[22px] border-b border-line px-5 pb-5 pt-6 sm:px-6">
        <div
          className="pointer-events-none absolute inset-0"
          style={{ backgroundImage: 'radial-gradient(85% 120% at 100% 0%, var(--primary-soft), transparent 68%)' }}
          aria-hidden="true"
        />
        <div className="relative">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="eyebrow">{meta.eyebrow}</div>
              <div className="mt-3 flex items-start gap-3">
                <IconTile icon={Icon} tone={meta.tone} size="lg" />
                <div className="min-w-0">
                  <h2 className="font-display text-[22px] font-bold leading-tight tracking-[-0.025em] text-ink">
                    {node.name}
                  </h2>
                  <p className="mt-1 text-[11px] text-muted">
                    {isRoot ? '目录根节点' : meta.label}
                    {node.isSystem && !isRoot ? ' · 系统容器受保护' : ''}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="mt-3 max-w-[560px] text-[12.5px] leading-relaxed text-ink-2/85">
            {node.description || '暂无描述，可通过「编辑描述」补充该节点的用途说明。'}
          </p>

          <div className="mt-4 rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">
                <FileText className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
                完整 DN
              </span>
              <CopyButton value={node.dn} label="复制 DN" />
            </div>
            <code className="mt-1 block select-all break-all font-mono text-[11.5px] leading-relaxed text-ink-2">
              {node.dn}
            </code>
          </div>

          <div
            className={cx(
              'mt-4 grid gap-3',
              stats.length >= 3 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:max-w-[380px]',
            )}
          >
            {stats.map((stat) => {
              const StatIcon = stat.icon;
              return (
                <div key={stat.label} className="rounded-[14px] border border-line bg-surface-2/70 px-3.5 py-3">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-muted">
                    <span className={cx('inline-flex h-5 w-5 items-center justify-center rounded-[6px]', toneTile[stat.tone])}>
                      <StatIcon className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                    </span>
                    {stat.label}
                  </div>
                  <div className="num mt-2 text-[24px] font-bold leading-none tracking-[-0.03em] text-ink">
                    {stat.value}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {isRoot ? (
              <>
                <Link to="/" className={buttonClassName('primary', 'sm')}>
                  <LayoutDashboard className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                  查看概览
                </Link>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<RefreshCw className={cx('h-3.5 w-3.5', loading && 'animate-spin')} strokeWidth={2} />}
                  onClick={onRefresh}
                  disabled={loading}
                >
                  刷新目录
                </Button>
              </>
            ) : null}

            {isUsers ? (
              <>
                <Button
                  size="sm"
                  icon={<Plus className="h-3.5 w-3.5" strokeWidth={2.2} />}
                  onClick={() => onOpenCreate(node.dn)}
                >
                  新建部门
                </Button>
                <Link to="/users" className={buttonClassName('secondary', 'sm')}>
                  <Users className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                  查看全部用户
                </Link>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.9} />}
                  onClick={() => onEditDescription(node)}
                >
                  编辑描述
                </Button>
              </>
            ) : null}

            {isDept ? (
              <>
                <Link
                  to={`/users?departmentDn=${encodeURIComponent(node.dn)}`}
                  className={buttonClassName('primary', 'sm')}
                >
                  <Users className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                  查看该部门用户
                </Link>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Plus className="h-3.5 w-3.5" strokeWidth={2.2} />}
                  onClick={() => onOpenCreate(node.dn)}
                >
                  新建子部门
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.9} />}
                  onClick={() => onEditDescription(node)}
                >
                  编辑描述
                </Button>
                <Button
                  size="sm"
                  variant="danger-soft"
                  icon={<Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />}
                  onClick={() => onDelete(node)}
                >
                  删除部门
                </Button>
              </>
            ) : null}

            {isGroups ? (
              <>
                <Link to="/groups" className={buttonClassName('primary', 'sm')}>
                  <UsersRound className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                  查看用户组
                </Link>
                <Link to="/groups?new=1" className={buttonClassName('secondary', 'sm')}>
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
                  新建用户组
                </Link>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.9} />}
                  onClick={() => onEditDescription(node)}
                >
                  编辑描述
                </Button>
              </>
            ) : null}

            {isServices ? (
              <>
                <Link to="/services" className={buttonClassName('primary', 'sm')}>
                  <KeyRound className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                  查看服务账号
                </Link>
                <Link to="/services?new=1" className={buttonClassName('secondary', 'sm')}>
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
                  新建服务账号
                </Link>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.9} />}
                  onClick={() => onEditDescription(node)}
                >
                  编辑描述
                </Button>
              </>
            ) : null}

            {!isRoot && !isUsers && !isGroups && !isServices && !isDept ? (
              <>
                <Link
                  to={`/users?departmentDn=${encodeURIComponent(node.dn)}`}
                  className={buttonClassName('primary', 'sm')}
                >
                  <Users className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
                  查看该节点用户
                </Link>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Pencil className="h-3.5 w-3.5" strokeWidth={1.9} />}
                  onClick={() => onEditDescription(node)}
                >
                  编辑描述
                </Button>
                <Button
                  size="sm"
                  variant="danger-soft"
                  icon={<Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />}
                  onClick={() => onDelete(node)}
                >
                  删除部门
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </div>

      <div className="px-5 py-5 sm:px-6">{preview}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Page                                                               */
/* ------------------------------------------------------------------ */

export function OrganizationPage() {
  useDocumentTitle('组织架构');
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const nodeParam = searchParams.get('node');

  const [rev, setRev] = useState(0);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [createParent, setCreateParent] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<FlatNode | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FlatNode | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const updateParams = useCallback(
    (patch: Record<string, string | null>) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(patch)) {
            if (value === null || value === '') next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const ousState = useAsyncData<OUData>(
    (signal) => api.get<OUData>('/ous', { signal }),
    `org-ous:${rev}`,
  );
  const data = ousState.data;
  const loading = ousState.loading;
  const error = ousState.error;

  const refresh = useCallback(() => setRev((value) => value + 1), []);

  const flat = useMemo(() => buildFlat(data), [data]);
  const rootNode = data ? flat.get(data.root.dn) : undefined;

  const fallbackDn = data
    ? data.usersBaseDn && flat.has(data.usersBaseDn)
      ? data.usersBaseDn
      : data.root.dn
    : null;
  const selectedDn = nodeParam && flat.has(nodeParam) ? nodeParam : fallbackDn;
  const selectedNode = selectedDn ? flat.get(selectedDn) : undefined;

  // Sync the URL with the effective selection (fills missing/invalid node params).
  useEffect(() => {
    if (loading || !data || !selectedDn) return;
    if (nodeParam !== selectedDn) updateParams({ node: selectedDn });
  }, [loading, data, selectedDn, nodeParam, updateParams]);

  // Default: users node expanded; keep the path to the selected node open.
  useEffect(() => {
    if (!data || !selectedDn || !flat.has(selectedDn)) return;
    setExpanded((prev) => {
      const next = new Set(prev);
      if (data.usersBaseDn) next.add(data.usersBaseDn);
      let cursor = flat.get(selectedDn);
      let guard = 0;
      while (cursor?.parentDn && guard < 24) {
        next.add(cursor.parentDn);
        cursor = flat.get(cursor.parentDn);
        guard += 1;
      }
      return next;
    });
  }, [data, selectedDn, flat]);

  const parentOptions = useMemo(() => {
    const options: { dn: string; label: string }[] = [];
    if (!data) return options;
    if (data.usersBaseDn) options.push({ dn: data.usersBaseDn, label: '用户根目录' });
    const usersNode = data.usersBaseDn ? flat.get(data.usersBaseDn) : undefined;
    const walk = (node: FlatNode, prefix: string) => {
      for (const child of node.children ?? []) {
        const childNode = flat.get(child.dn);
        if (!childNode || childNode.kind !== 'department') continue;
        const label = `${prefix} / ${childNode.name}`;
        options.push({ dn: childNode.dn, label });
        walk(childNode, label);
      }
    };
    if (usersNode) walk(usersNode, '用户根目录');
    return options;
  }, [data, flat]);

  const selectNode = (dn: string) => updateParams({ node: dn });

  const toggleExpand = (dn: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(dn)) next.delete(dn);
      else next.add(dn);
      return next;
    });
  };

  const openCreate = (parentDn?: string) => {
    if (!data || !data.usersBaseDn) return;
    const candidate =
      parentDn ??
      (selectedNode &&
      (selectedNode.kind === 'department' || selectedNode.dn === data.usersBaseDn)
        ? selectedNode.dn
        : data.usersBaseDn);
    setCreateParent(candidate || data.usersBaseDn);
  };

  const handleCreated = (ou: OUNode, parentDn: string) => {
    setCreateParent(null);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (data?.usersBaseDn) next.add(data.usersBaseDn);
      next.add(parentDn);
      let cursor = flat.get(parentDn);
      let guard = 0;
      while (cursor?.parentDn && guard < 24) {
        next.add(cursor.parentDn);
        cursor = flat.get(cursor.parentDn);
        guard += 1;
      }
      return next;
    });
    updateParams({ node: ou.dn });
    refresh();
    const parentName = parentDn === data?.usersBaseDn ? '用户根目录' : flat.get(parentDn)?.name ?? '上级部门';
    toast.success('部门已创建', `「${ou.name}」已创建在「${parentName}」下`);
  };

  const handleEditSaved = (updated: OUNode) => {
    setEditTarget(null);
    refresh();
    toast.success('描述已更新', `「${updated.name}」的描述已保存`);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteLoading) return;
    const target = deleteTarget;
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      await api.delete<{ ok: boolean }>(`/ous/${encodeURIComponent(target.dn)}`);
      setDeleteTarget(null);
      const fallbackParent = target.parentDn || data?.usersBaseDn || data?.root.dn || null;
      if (fallbackParent) updateParams({ node: fallbackParent });
      refresh();
      toast.success('部门已删除', `「${target.name}」已从目录树中移除`);
    } catch (err) {
      if (hasErrorCode(err, 'SYSTEM_OU')) {
        setDeleteError('系统容器（用户 / 用户组 / 服务账号）受保护，不能删除。');
      } else if (hasErrorCode(err, 'OU_NOT_EMPTY')) {
        const details = err instanceof ApiError ? (err.details as { users?: number; ous?: number } | undefined) : undefined;
        const users = typeof details?.users === 'number' ? details.users : null;
        const ous = typeof details?.ous === 'number' ? details.ous : null;
        if (users !== null || ous !== null) {
          setDeleteError(
            `部门非空，无法删除：仍有 ${users ?? '若干'} 位用户、${ous ?? '若干'} 个子部门。请先迁移用户或删除子部门后再试。`,
          );
        } else {
          setDeleteError(err instanceof ApiError ? err.message : '部门非空，无法删除。');
        }
      } else {
        setDeleteError(errorMessage(err));
      }
    } finally {
      setDeleteLoading(false);
    }
  };

  const renderTreeRow = (node: FlatNode, depth: number): ReactNode => {
    const children = (node.children ?? [])
      .map((child) => flat.get(child.dn))
      .filter((child): child is FlatNode => Boolean(child));
    const hasChildren = children.length > 0;
    const isExpanded = expanded.has(node.dn);
    const active = selectedDn === node.dn;
    const meta = ouKindMeta(node.kind);
    const Icon = meta.icon;
    const isSystem = node.kind === 'users' || node.kind === 'groups' || node.kind === 'services';
    const countLabel =
      node.kind === 'groups'
        ? `${node.counts.groups} 组`
        : node.kind === 'services'
          ? `${node.counts.services} 个`
          : `${node.counts.users} 人`;
    return (
      <div key={node.dn}>
        <div
          className={cx(
            'group flex items-center gap-0.5 rounded-[11px] pr-1 transition-colors',
            active ? 'bg-primary/[0.07]' : 'hover:bg-ink/[0.035]',
          )}
          style={{ paddingLeft: 2 + depth * 14 }}
        >
          <button
            type="button"
            onClick={() => toggleExpand(node.dn)}
            disabled={!hasChildren}
            aria-label={hasChildren ? `${isExpanded ? '收起' : '展开'} ${node.name}` : undefined}
            aria-expanded={hasChildren ? isExpanded : undefined}
            className={cx(
              'inline-flex h-8 w-6 shrink-0 items-center justify-center rounded-[8px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
              hasChildren ? 'text-muted hover:bg-ink/[0.06] hover:text-ink' : 'cursor-default',
            )}
          >
            {hasChildren ? (
              <ChevronRight
                className={cx('h-3.5 w-3.5 transition-transform duration-150', isExpanded && 'rotate-90')}
                strokeWidth={2}
                aria-hidden="true"
              />
            ) : (
              <span className="h-1 w-1 rounded-full bg-line-strong" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => selectNode(node.dn)}
            aria-current={active ? 'true' : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-[8px] py-2 pr-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <span className={cx('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px]', toneTile[meta.tone])}>
              <Icon className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="truncate text-[12.5px] font-medium text-ink">{node.name}</span>
              {isSystem ? (
                <span className="hidden shrink-0 rounded-full bg-ink/[0.05] px-1.5 py-0.5 text-[9px] font-medium text-muted sm:inline">
                  系统
                </span>
              ) : null}
            </span>
            <span
              className={cx(
                'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums',
                active ? 'bg-primary/10 text-primary' : 'bg-ink/[0.05] text-muted',
              )}
            >
              {countLabel}
            </span>
          </button>
          {node.kind === 'department' ? (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                openCreate(node.dn);
              }}
              aria-label={`在 ${node.name} 下新建子部门`}
              title="新建子部门"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-muted opacity-100 transition-[opacity,background-color,color] hover:bg-primary/10 hover:text-primary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 lg:opacity-0 lg:group-hover:opacity-100"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {hasChildren && isExpanded ? (
          <div className="space-y-0.5">
            {children.map((child) => renderTreeRow(child, depth + 1))}
          </div>
        ) : null}
      </div>
    );
  };

  const rootChildren = (rootNode?.children ?? [])
    .map((child) => flat.get(child.dn))
    .filter((child): child is FlatNode => Boolean(child));

  return (
    <div>
      <PageHeader
        eyebrow="Directory / Organization"
        title="组织架构"
        description="浏览目录树，管理部门与系统容器。"
        actions={
          <Button
            icon={<Plus className="h-4 w-4" strokeWidth={2.2} />}
            onClick={() => openCreate()}
            disabled={!data}
          >
            新建部门
          </Button>
        }
      />

      {loading && !data ? (
        <div className="mt-6 grid gap-5 lg:grid-cols-12" role="status" aria-label="正在加载组织架构">
          <div className="rounded-[22px] border border-line bg-surface p-5 lg:col-span-5">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="mt-4 h-[58px] rounded-[12px]" />
            <div className="mt-3 space-y-2">
              {[0, 1, 2, 3, 4, 5, 6].map((index) => (
                <Skeleton key={index} className="h-10 w-full rounded-[11px]" />
              ))}
            </div>
          </div>
          <div className="rounded-[22px] border border-line bg-surface p-6 lg:col-span-7">
            <Skeleton className="h-4 w-24" />
            <div className="mt-4 flex items-center gap-3">
              <Skeleton className="h-12 w-12 rounded-[14px]" />
              <div className="space-y-2">
                <Skeleton className="h-5 w-36" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
            <Skeleton className="mt-4 h-4 w-2/3" />
            <Skeleton className="mt-4 h-[64px] w-full rounded-[12px]" />
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Skeleton className="h-[76px] rounded-[14px]" />
              <Skeleton className="h-[76px] rounded-[14px]" />
            </div>
            <div className="mt-5 flex gap-2">
              <Skeleton className="h-9 w-28 rounded-[10px]" />
              <Skeleton className="h-9 w-28 rounded-[10px]" />
            </div>
            <div className="mt-6 space-y-2 border-t border-line pt-5">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-12 w-full rounded-[12px]" />
              ))}
            </div>
          </div>
        </div>
      ) : error && !data ? (
        <div className="mt-7 rounded-[22px] border border-line bg-surface shadow-[var(--shadow-sm)]">
          <ErrorState title="加载组织架构失败" message={error.message} onRetry={ousState.reload} />
        </div>
      ) : data && rootNode && selectedNode ? (
        <>
          {error ? (
            <InlineAlert
              tone="error"
              className="mt-4"
              action={
                <button
                  type="button"
                  onClick={ousState.reload}
                  className="shrink-0 text-[11.5px] font-medium underline underline-offset-2"
                >
                  重试
                </button>
              }
            >
              刷新目录结构失败：{error.message}
            </InlineAlert>
          ) : null}

          <div className="mt-6 grid gap-5 lg:grid-cols-12">
            {/* Tree card */}
            <div className="flex min-w-0 flex-col overflow-hidden rounded-[22px] border border-line bg-surface shadow-[var(--shadow-sm)] lg:sticky lg:top-[88px] lg:col-span-5 lg:max-h-[calc(100dvh-112px)] lg:self-start">
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-5 py-4">
                <div>
                  <div className="eyebrow">Directory Tree</div>
                  <h2 className="mt-1.5 font-display text-[16px] font-bold tracking-[-0.02em] text-ink">目录结构</h2>
                </div>
                <span className="shrink-0 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[10.5px] font-medium tabular-nums text-muted">
                  {data.root.counts.ous} 个组织单元
                </span>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-3.5">
                {/* Root */}
                <button
                  type="button"
                  onClick={() => selectNode(rootNode.dn)}
                  aria-current={selectedDn === rootNode.dn ? 'true' : undefined}
                  className={cx(
                    'flex w-full items-center gap-2.5 rounded-[12px] border px-2.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                    selectedDn === rootNode.dn
                      ? 'border-primary/35 bg-primary/[0.06]'
                      : 'border-transparent hover:bg-ink/[0.035]',
                  )}
                >
                  <IconTile icon={Building2} tone="iris" size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold leading-tight text-ink">
                      {rootNode.name}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[10px] leading-tight text-muted">
                      {rootNode.dn}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-ink/[0.05] px-2 py-0.5 text-[10px] font-medium tabular-nums text-muted">
                    {data.root.counts.users} 人
                  </span>
                </button>

                <div className="mt-1.5 space-y-0.5">
                  {rootChildren.map((child) => renderTreeRow(child, 0))}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 border-t border-line px-4 py-3 text-[10.5px] leading-relaxed text-muted">
                <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-line-strong text-[8px] font-semibold" aria-hidden="true">
                  i
                </span>
                点击节点查看详情，点击箭头展开或收起子部门；部门节点悬停可快速新建子部门。
              </div>
            </div>

            {/* Detail card */}
            <NodeDetail
              node={selectedNode}
              data={data}
              flat={flat}
              loading={loading}
              onSelectNode={selectNode}
              onOpenCreate={openCreate}
              onEditDescription={(node) => setEditTarget(node)}
              onDelete={(node) => {
                setDeleteError(null);
                setDeleteTarget(node);
              }}
              onRefresh={refresh}
            />
          </div>
        </>
      ) : null}

      {/* Modals */}
      <CreateOuModal
        open={Boolean(createParent)}
        defaultParentDn={createParent ?? data?.usersBaseDn ?? ''}
        parentOptions={parentOptions}
        onClose={() => setCreateParent(null)}
        onCreated={handleCreated}
      />

      <EditOuDescriptionModal
        node={editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={handleEditSaved}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteLoading) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => void handleConfirmDelete()}
        title={`删除部门 ${deleteTarget?.name ?? ''}？`}
        description="删除后该部门将从目录树中移除，此操作不可撤销。仅空部门可以删除；系统容器（用户 / 用户组 / 服务账号）受保护，不提供删除。"
        confirmLabel="删除部门"
        loading={deleteLoading}
        error={deleteError}
      >
        {deleteTarget ? (
          <div className="space-y-2.5">
            <div className="rounded-[12px] border border-line bg-surface-2/70 px-3.5 py-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">部门 DN</div>
              <code className="mt-1 block break-all font-mono text-[11.5px] leading-relaxed text-ink-2">
                {deleteTarget.dn}
              </code>
            </div>
            {deleteTarget.counts.users > 0 || deleteTarget.counts.ous > 0 ? (
              <InlineAlert tone="warning">
                该部门当前包含{' '}
                <span className="font-semibold">{deleteTarget.counts.users}</span> 位用户、
                <span className="font-semibold">{deleteTarget.counts.ous}</span> 个子部门。非空部门会被后端拒绝删除，
                请先迁移用户或移除子部门。
              </InlineAlert>
            ) : (
              <p className="text-[11.5px] leading-relaxed text-muted">
                该部门当前为空（无用户与子部门），可以安全删除；删除后其描述与层级关系将一并移除。
              </p>
            )}
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
