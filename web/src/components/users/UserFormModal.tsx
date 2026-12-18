import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  Check,
  LockKeyhole,
  Sparkles,
  UserCog,
  UserPlus,
} from 'lucide-react';
import { ApiError, api, errorMessage, hasErrorCode } from '../../lib/api';
import {
  EMAIL_RE,
  UID_RE,
  splitName,
} from '../../lib/format';
import { randomPassword } from '../../lib/random';
import type { User } from '../../lib/types';
import { Button } from '../Button';
import {
  Field,
  PasswordInput,
  PasswordStrengthMeter,
  SelectInput,
  TextArea,
  TextInput,
} from '../Inputs';
import { CopyButton, IconTile, InlineAlert } from '../Misc';
import { Modal } from '../Modal';

type Mode = 'create' | 'edit';

interface FormValues {
  cn: string;
  uid: string;
  mail: string;
  telephoneNumber: string;
  title: string;
  departmentDn: string;
  employeeNumber: string;
  password: string;
  description: string;
}

type FieldKey = keyof FormValues;
type FieldErrors = Partial<Record<FieldKey, string>>;

const EMPTY_VALUES: FormValues = {
  cn: '',
  uid: '',
  mail: '',
  telephoneNumber: '',
  title: '',
  departmentDn: '',
  employeeNumber: '',
  password: '',
  description: '',
};

const FIELD_IDS: Record<FieldKey, string> = {
  cn: 'user-form-cn',
  uid: 'user-form-uid',
  mail: 'user-form-mail',
  telephoneNumber: 'user-form-phone',
  title: 'user-form-title',
  departmentDn: 'user-form-dept',
  employeeNumber: 'user-form-employee',
  password: 'user-form-password',
  description: 'user-form-desc',
};

function focusField(field: FieldKey) {
  requestAnimationFrame(() => {
    const el = document.getElementById(FIELD_IDS[field]);
    if (el) {
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  });
}

export interface UserFormModalProps {
  open: boolean;
  mode: Mode;
  user: User | null;
  departments: { dn: string; name: string }[];
  usersBaseDn: string;
  departmentsLoading?: boolean;
  /** Pre-selected department for a new user (e.g. when created from a department page). */
  defaultDepartmentDn?: string;
  onClose: () => void;
  onSaved: (user: User, mode: Mode) => void;
}

export function UserFormModal({
  open,
  mode,
  user,
  departments,
  usersBaseDn,
  departmentsLoading = false,
  defaultDepartmentDn,
  onClose,
  onSaved,
}: UserFormModalProps) {
  const [values, setValues] = useState<FormValues>(EMPTY_VALUES);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [generated, setGenerated] = useState(false);

  const errorRef = useRef<HTMLDivElement>(null);
  const defaultDeptRef = useRef(defaultDepartmentDn);
  defaultDeptRef.current = defaultDepartmentDn;

  // Reset the form whenever the modal opens or targets another user.
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setSubmitting(false);
    setGenerated(false);
    if (mode === 'edit' && user) {
      setValues({
        cn: user.cn ?? '',
        uid: user.uid ?? '',
        mail: user.mail ?? '',
        telephoneNumber: user.telephoneNumber ?? '',
        title: user.title ?? '',
        departmentDn: user.departmentDn ?? usersBaseDn ?? '',
        employeeNumber: user.employeeNumber ?? '',
        password: '',
        description: user.description ?? '',
      });
    } else {
      setValues({ ...EMPTY_VALUES, departmentDn: defaultDeptRef.current || '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, user?.dn, user?.updatedAt]);

  // Deep-linked modal: departments may arrive after the modal opened.
  useEffect(() => {
    if (!open || mode !== 'create') return;
    if (!values.departmentDn && defaultDepartmentDn) {
      setValues((prev) => (prev.departmentDn ? prev : { ...prev, departmentDn: defaultDepartmentDn }));
    }
  }, [open, mode, defaultDepartmentDn, values.departmentDn]);

  useEffect(() => {
    if (formError) errorRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [formError]);

  const departmentOptions = useMemo(() => {
    const options: { dn: string; name: string }[] = [];
    if (usersBaseDn) options.push({ dn: usersBaseDn, name: '未分组' });
    for (const dept of departments) {
      if (!dept.dn || dept.dn === usersBaseDn) continue;
      if (!options.some((option) => option.dn === dept.dn)) options.push({ dn: dept.dn, name: dept.name });
    }
    if (values.departmentDn && !options.some((option) => option.dn === values.departmentDn)) {
      options.unshift({ dn: values.departmentDn, name: user?.department || '当前部门' });
    }
    return options;
  }, [departments, usersBaseDn, values.departmentDn, user?.department]);

  const setField = <K extends FieldKey>(key: K, value: FormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (key === 'password') setGenerated(false);
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (formError) setFormError(null);
  };

  const handleGenerate = () => {
    const generatedPassword = randomPassword({ length: 14, symbols: true });
    setValues((prev) => ({ ...prev, password: generatedPassword }));
    setGenerated(true);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.password;
      return next;
    });
  };

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    const cn = values.cn.trim();
    if (!cn) next.cn = '请输入姓名';
    else if (cn.length > 128) next.cn = '姓名不能超过 128 个字符';

    if (mode === 'create') {
      const uid = values.uid.trim();
      if (!uid) next.uid = '请输入用户名';
      else if (!UID_RE.test(uid)) {
        next.uid = '用户名需以字母开头，2–32 位，仅可包含字母、数字、点、下划线或连字符';
      }
    }

    const mail = values.mail.trim();
    if (mail && !EMAIL_RE.test(mail)) next.mail = '邮箱格式不正确，例如 name@test.org';

    const phone = values.telephoneNumber.trim();
    if (phone && !/^[0-9+\-\s()]{5,20}$/.test(phone)) {
      next.telephoneNumber = '手机号格式不正确，请填写 5–20 位数字';
    }
    if (values.title.trim().length > 128) next.title = '职位不能超过 128 个字符';
    if (values.employeeNumber.trim().length > 64) next.employeeNumber = '工号不能超过 64 个字符';
    if (values.description.trim().length > 500) next.description = '备注不能超过 500 个字符';

    if (!values.departmentDn) next.departmentDn = '请选择所属部门';

    if (mode === 'create') {
      if (!values.password) next.password = '请设置初始密码';
      else if (values.password.length < 8) next.password = '密码至少需要 8 位';
    }
    return next;
  };

  const applyApiError = (err: unknown) => {
    if (hasErrorCode(err, 'UID_TAKEN')) {
      setErrors((prev) => ({ ...prev, uid: '该用户名已被占用，请更换一个' }));
      focusField('uid');
      return;
    }
    if (hasErrorCode(err, 'INVALID_EMAIL')) {
      setErrors((prev) => ({ ...prev, mail: err instanceof ApiError ? err.message : '邮箱格式不正确' }));
      focusField('mail');
      return;
    }
    if (hasErrorCode(err, 'INVALID_PHONE')) {
      setErrors((prev) => ({ ...prev, telephoneNumber: err instanceof ApiError ? err.message : '手机号格式不正确' }));
      focusField('telephoneNumber');
      return;
    }
    if (err instanceof ApiError) {
      const details = err.details as { field?: string; errors?: Record<string, string> } | undefined;
      const field = details?.field as FieldKey | undefined;
      if (field && field in FIELD_IDS) {
        setErrors((prev) => ({ ...prev, [field]: err.message }));
        focusField(field);
        return;
      }
      setFormError(err.message);
      return;
    }
    setFormError(errorMessage(err));
  };

  const handleSubmit = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (submitting) return;
    setFormError(null);
    const nextErrors = validate();
    setErrors(nextErrors);
    const firstError = Object.keys(nextErrors)[0] as FieldKey | undefined;
    if (firstError) {
      focusField(firstError);
      return;
    }

    setSubmitting(true);
    try {
      const cn = values.cn.trim();
      const parts = splitName(cn);
      let saved: User;
      if (mode === 'create') {
        const body: Record<string, unknown> = {
          uid: values.uid.trim(),
          cn,
          sn: parts.sn,
          departmentDn: values.departmentDn,
          password: values.password,
        };
        if (parts.givenName) body.givenName = parts.givenName;
        const mail = values.mail.trim();
        if (mail) body.mail = mail;
        const phone = values.telephoneNumber.trim();
        if (phone) body.telephoneNumber = phone;
        const title = values.title.trim();
        if (title) body.title = title;
        const employeeNumber = values.employeeNumber.trim();
        if (employeeNumber) body.employeeNumber = employeeNumber;
        const description = values.description.trim();
        if (description) body.description = description;

        const response = await api.post<{ user: User }>('/users', body);
        saved = response.user;
      } else {
        if (!user) return;
        const body: Record<string, unknown> = {
          mail: values.mail.trim(),
          telephoneNumber: values.telephoneNumber.trim(),
          title: values.title.trim(),
          employeeNumber: values.employeeNumber.trim(),
          description: values.description.trim(),
          departmentDn: values.departmentDn,
        };
        if (cn !== (user.cn ?? '')) {
          body.cn = cn;
          body.sn = parts.sn;
          body.givenName = parts.givenName;
        }
        const response = await api.patch<{ user: User }>(
          `/users/${encodeURIComponent(user.dn)}`,
          body,
        );
        saved = response.user;
      }
      onSaved(saved, mode);
    } catch (err) {
      applyApiError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const isEdit = mode === 'edit';

  return (
    <Modal
      open={open}
      onClose={onClose}
      closable={!submitting}
      size="lg"
      icon={<IconTile icon={isEdit ? UserCog : UserPlus} tone="iris" />}
      title={isEdit ? '编辑用户' : '新建用户'}
      description={
        isEdit
          ? `更新 ${user?.cn ?? '用户'} 的资料；修改部门会自动同步其用户组归属。`
          : '填写基本信息与初始凭据，新成员会立即写入目录。'
      }
      footer={
        <>
          <Button
            variant="secondary"
            onClick={onClose}
            disabled={submitting}
            className="w-full sm:w-auto"
          >
            取消
          </Button>
          <Button
            type="submit"
            form="user-form"
            loading={submitting}
            icon={<Check className="h-4 w-4" strokeWidth={2.2} />}
            className="w-full sm:w-auto"
          >
            {isEdit ? '保存修改' : '创建用户'}
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={handleSubmit} noValidate>
        {formError ? (
          <div ref={errorRef} className="mb-4">
            <InlineAlert tone="error">{formError}</InlineAlert>
          </div>
        ) : null}

        <div className="grid gap-x-5 gap-y-5 sm:grid-cols-2">
          {/* Left column — basic info */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
              <span className="h-3 w-0.5 rounded-full bg-primary/70" aria-hidden="true" />
              基本信息
            </div>

            <Field
              label="姓名"
              htmlFor="user-form-cn"
              required
              error={errors.cn}
              hint={isEdit ? '修改姓名会同步更新 cn、sn 与 givenName。' : '中文姓名会自动拆分姓与名；英文姓名以最后一个词为姓。'}
            >
              <TextInput
                id="user-form-cn"
                data-autofocus
                value={values.cn}
                onChange={(event) => setField('cn', event.target.value)}
                placeholder="例如 林辰"
                autoComplete="off"
                invalid={Boolean(errors.cn)}
                maxLength={128}
              />
            </Field>

            <Field
              label="用户名"
              htmlFor="user-form-uid"
              required={!isEdit}
              error={errors.uid}
              hint={
                isEdit
                  ? '用户名创建后不可修改，登录与绑定均使用该值。'
                  : '2–32 位，字母开头，可含数字、点、下划线、连字符'
              }
            >
              <TextInput
                id="user-form-uid"
                value={values.uid}
                onChange={(event) => setField('uid', event.target.value)}
                placeholder="例如 linchen"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                disabled={isEdit}
                invalid={Boolean(errors.uid)}
                maxLength={32}
                className="font-mono text-[12.5px]"
              />
            </Field>

            <Field label="邮箱" htmlFor="user-form-mail" error={errors.mail}>
              <TextInput
                id="user-form-mail"
                type="email"
                value={values.mail}
                onChange={(event) => setField('mail', event.target.value)}
                placeholder="name@test.org"
                autoComplete="off"
                invalid={Boolean(errors.mail)}
                maxLength={254}
              />
            </Field>

            <Field label="手机" htmlFor="user-form-phone" error={errors.telephoneNumber}>
              <TextInput
                id="user-form-phone"
                type="tel"
                value={values.telephoneNumber}
                onChange={(event) => setField('telephoneNumber', event.target.value)}
                placeholder="例如 13800010001"
                autoComplete="off"
                invalid={Boolean(errors.telephoneNumber)}
                maxLength={20}
              />
            </Field>

            <Field label="职位" htmlFor="user-form-title" error={errors.title}>
              <TextInput
                id="user-form-title"
                value={values.title}
                onChange={(event) => setField('title', event.target.value)}
                placeholder="例如 前端工程师"
                autoComplete="off"
                invalid={Boolean(errors.title)}
                maxLength={128}
              />
            </Field>
          </div>

          {/* Right column — org & security */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-muted">
              <span className="h-3 w-0.5 rounded-full bg-accent/70" aria-hidden="true" />
              组织与安全
            </div>

            <Field
              label="部门"
              htmlFor="user-form-dept"
              required
              error={errors.departmentDn}
              hint="未分组表示直属用户根目录；修改部门会自动移动用户 DN。"
            >
              <SelectInput
                id="user-form-dept"
                value={values.departmentDn}
                onChange={(event) => setField('departmentDn', event.target.value)}
                invalid={Boolean(errors.departmentDn)}
                disabled={departmentOptions.length === 0}
              >
                {departmentOptions.length === 0 ? (
                  <option value="">{departmentsLoading ? '正在加载部门…' : '暂无可用部门'}</option>
                ) : (
                  departmentOptions.map((option) => (
                    <option key={option.dn} value={option.dn}>
                      {option.name}
                    </option>
                  ))
                )}
              </SelectInput>
            </Field>

            <Field label="工号" htmlFor="user-form-employee" error={errors.employeeNumber}>
              <TextInput
                id="user-form-employee"
                value={values.employeeNumber}
                onChange={(event) => setField('employeeNumber', event.target.value)}
                placeholder="例如 T0014"
                autoComplete="off"
                invalid={Boolean(errors.employeeNumber)}
                maxLength={64}
                className="font-mono text-[12.5px]"
              />
            </Field>

            {isEdit ? (
              <div className="flex items-start gap-2.5 rounded-[12px] border border-line bg-surface-2 px-3.5 py-3 text-[12px] leading-relaxed">
                <LockKeyhole className="mt-[2px] h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} aria-hidden="true" />
                <div>
                  <p className="font-medium text-ink">密码不在此处修改</p>
                  <p className="mt-0.5 text-muted">
                    如需重置该用户的密码，请关闭本窗口后使用用户详情中的「重置密码」。
                  </p>
                </div>
              </div>
            ) : (
              <div>
                <Field
                  label="初始密码"
                  htmlFor="user-form-password"
                  required
                  error={errors.password}
                  extra={
                    <button
                      type="button"
                      onClick={handleGenerate}
                      className="inline-flex items-center gap-1 rounded-[6px] text-[11px] font-medium text-primary transition-colors hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      <Sparkles className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                      随机生成
                    </button>
                  }
                >
                  <PasswordInput
                    id="user-form-password"
                    value={values.password}
                    onChange={(event) => setField('password', event.target.value)}
                    placeholder="至少 8 位"
                    autoComplete="new-password"
                    invalid={Boolean(errors.password)}
                    maxLength={128}
                  />
                  <PasswordStrengthMeter value={values.password} />
                  {generated && values.password ? (
                    <div className="mt-2 flex items-center gap-2 rounded-[10px] border border-line bg-surface-2 px-3 py-2">
                      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">
                        已生成
                      </span>
                      <code
                        className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink"
                        title={values.password}
                      >
                        {values.password}
                      </code>
                      <CopyButton value={values.password} label="复制密码" />
                    </div>
                  ) : null}
                </Field>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                  密码将以 SSHA 哈希写入目录，请通过安全渠道告知用户；创建后也可在用户详情中重置密码。
                </p>
              </div>
            )}

            <Field label="备注" htmlFor="user-form-desc" error={errors.description}>
              <TextArea
                id="user-form-desc"
                value={values.description}
                onChange={(event) => setField('description', event.target.value)}
                placeholder="职责范围、备注或补充说明（可选）"
                rows={3}
                invalid={Boolean(errors.description)}
                maxLength={500}
              />
            </Field>
          </div>
        </div>
      </form>
    </Modal>
  );
}
