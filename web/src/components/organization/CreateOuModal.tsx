import { useEffect, useState, type FormEvent } from 'react';
import { Building2, Check } from 'lucide-react';
import { ApiError, api, errorMessage, hasErrorCode } from '../../lib/api';
import { OU_NAME_FORBIDDEN_RE } from '../../lib/format';
import type { OUNode } from '../../lib/types';
import { Button } from '../Button';
import { Field, SelectInput, TextArea, TextInput } from '../Inputs';
import { IconTile, InlineAlert } from '../Misc';
import { Modal } from '../Modal';

export interface CreateOuModalProps {
  open: boolean;
  /** Preselected parent DN (e.g. selected department or the users container). */
  defaultParentDn: string;
  /** Parent choices: users root container + all existing departments. */
  parentOptions: { dn: string; label: string }[];
  onClose: () => void;
  onCreated: (ou: OUNode, parentDn: string) => void;
}

export function CreateOuModal({
  open,
  defaultParentDn,
  parentOptions,
  onClose,
  onCreated,
}: CreateOuModalProps) {
  const [name, setName] = useState('');
  const [parentDn, setParentDn] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<{ name?: string; parentDn?: string; description?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setErrors({});
    setFormError(null);
    setSubmitting(false);
    const fallback = parentOptions[0]?.dn ?? '';
    setParentDn(
      defaultParentDn && parentOptions.some((option) => option.dn === defaultParentDn)
        ? defaultParentDn
        : fallback,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultParentDn]);

  const handleSubmit = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (submitting) return;
    setFormError(null);
    const nextErrors: { name?: string; parentDn?: string; description?: string } = {};
    const trimmedName = name.trim();
    if (!trimmedName) nextErrors.name = '请输入部门名称';
    else if (trimmedName.length > 64) nextErrors.name = '部门名称不能超过 64 个字符';
    else if (OU_NAME_FORBIDDEN_RE.test(trimmedName)) {
      nextErrors.name = '部门名称不能包含逗号、等号、加号、引号、反斜杠、尖括号或分号';
    }
    if (!parentDn) nextErrors.parentDn = '请选择上级部门';
    if (description.trim().length > 500) nextErrors.description = '描述不能超过 500 个字符';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      requestAnimationFrame(() => {
        if (nextErrors.name) document.getElementById('ou-form-name')?.focus();
      });
      return;
    }

    setSubmitting(true);
    try {
      const response = await api.post<{ ou: OUNode }>('/ous', {
        name: trimmedName,
        parentDn,
        description: description.trim(),
      });
      onCreated(response.ou, parentDn);
    } catch (err) {
      if (hasErrorCode(err, 'OU_EXISTS') || (err instanceof ApiError && err.status === 409)) {
        const message = err instanceof ApiError ? err.message : '';
        setErrors((prev) => ({ ...prev, name: message || '同级目录下已存在同名部门，请更换名称' }));
        requestAnimationFrame(() => document.getElementById('ou-form-name')?.focus());
      } else if (err instanceof ApiError) {
        const details = err.details as { field?: string } | undefined;
        if (details?.field === 'name') {
          setErrors((prev) => ({ ...prev, name: err.message }));
        } else if (details?.field === 'parentDn') {
          setErrors((prev) => ({ ...prev, parentDn: err.message }));
        } else {
          setFormError(err.message);
        }
      } else {
        setFormError(errorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      closable={!submitting}
      size="md"
      icon={<IconTile icon={Building2} tone="sky" />}
      title="新建部门"
      description="部门会创建在所选上级目录下；仅可在用户根目录（用户容器）及其子部门下创建。"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting} className="w-full sm:w-auto">
            取消
          </Button>
          <Button
            type="submit"
            form="ou-form"
            loading={submitting}
            icon={<Check className="h-4 w-4" strokeWidth={2.2} />}
            className="w-full sm:w-auto"
          >
            创建部门
          </Button>
        </>
      }
    >
      <form id="ou-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError ? (
          <InlineAlert tone="error">{formError}</InlineAlert>
        ) : null}

        <Field
          label="部门名称"
          htmlFor="ou-form-name"
          required
          error={errors.name}
          hint="1–64 个字符，不能包含逗号、等号、加号、引号、反斜杠、尖括号或分号。"
        >
          <TextInput
            id="ou-form-name"
            data-autofocus
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            }}
            placeholder="例如 数据平台部"
            autoComplete="off"
            invalid={Boolean(errors.name)}
            maxLength={64}
          />
        </Field>

        <Field
          label="上级部门"
          htmlFor="ou-form-parent"
          required
          error={errors.parentDn}
          hint="可以选择用户根目录或任意已存在的部门；部门会显示在其下方。"
        >
          <SelectInput
            id="ou-form-parent"
            value={parentDn}
            onChange={(event) => {
              setParentDn(event.target.value);
              if (errors.parentDn) setErrors((prev) => ({ ...prev, parentDn: undefined }));
            }}
            invalid={Boolean(errors.parentDn)}
          >
            {parentOptions.map((option) => (
              <option key={option.dn} value={option.dn}>
                {option.label}
              </option>
            ))}
          </SelectInput>
        </Field>

        <Field
          label="描述"
          htmlFor="ou-form-desc"
          error={errors.description}
          hint="简要说明部门的职责与范围（可选，最多 500 字）。"
        >
          <TextArea
            id="ou-form-desc"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              if (errors.description) setErrors((prev) => ({ ...prev, description: undefined }));
            }}
            placeholder="例如：负责数据平台建设、数据治理与 BI 分析支持。"
            rows={3}
            maxLength={500}
            invalid={Boolean(errors.description)}
          />
        </Field>
      </form>
    </Modal>
  );
}
