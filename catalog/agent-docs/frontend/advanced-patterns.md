---
title: Advanced Frontend Patterns
description: Production patterns for the generated React frontend: error interceptor, cascade loading, post-refresh, inline dialogs, row highlighting, custom implementations and configuration.
aliases: [frontend custom component, cascade loading, table row highlighting, inline dialog creation, postRefresh hook, frontend error interceptor, frontend configuration]
keywords: [postRefresh, IMaskInput, cascade, Dimension, configuration, custom component]
tags: [domain:frontend, layer:frontend, status:platform]
---

# Advanced Frontend Patterns

This document covers advanced customization patterns identified from production JUDO applications. These patterns extend beyond standard development workflows and demonstrate sophisticated techniques for complex requirements.

## Table of Contents

- [Dimension Parameters Component System](#dimension-parameters-component-system)
- [Error Interceptor Pattern](#error-interceptor-pattern)
- [Pure State Transformation Functions](#pure-state-transformation-functions)
- [IMaskInput Integration](#imaskinput-integration)
- [Cascade Loading Pattern](#cascade-loading-pattern)
- [PostRefresh Action Hook](#postrefresh-action-hook)
- [Inline Dialog Creation Pattern](#inline-dialog-creation-pattern)
- [Table Row Highlighting System](#table-row-highlighting-system)
- [Custom Component Replacement](#custom-component-replacement)
- [Configuration Patterns](#configuration-patterns)
- [Date and Time Field Semantics (Same-Day Guard)](#date-and-time-field-semantics-same-day-guard)

---

## Dimension Parameters Component System

### Overview

A generic, reusable component system for rendering dynamic parameter groups with support for multi-line tables, type-aware rendering, and inline editing.

### Use Cases

- Dynamic form fields based on configuration
- Multi-row parameter tables with add/delete operations
- Type-specific input rendering (text, number, select, date)
- Read-only vs edit mode switching

### Implementation

#### Component Interface

```typescript
interface DimensionParametersComponentProps<T, R> {
  dimensionGroups: Array<T> | undefined | null;
  onValueChange: (identifier: string, propertyName: keyof R, value: any) => void;
  onRowAdd: (groupIdentifier: string, templateParameters: Array<R>) => void;
  onRowDelete: (groupIdentifier: string, rowIdentifier: string) => void;
  editMode?: boolean;
  readOnly?: boolean;
}
```

#### Type-Aware Rendering

```typescript
const renderParameterValue = (
  parameter: ParameterType,
  editMode: boolean,
  onValueChange: (id: string, prop: string, value: any) => void
) => {
  const { __identifier, parameterType, name, value } = parameter;

  if (!editMode) {
    return <Typography>{value || '-'}</Typography>;
  }

  switch (parameterType) {
    case 'TEXT':
      return (
        <TextField
          value={value || ''}
          onChange={(e) => onValueChange(__identifier, 'value', e.target.value)}
          fullWidth
        />
      );

    case 'NUMBER':
      return (
        <TextField
          type="number"
          value={value || ''}
          onChange={(e) => onValueChange(__identifier, 'value', parseFloat(e.target.value))}
          fullWidth
        />
      );

    case 'SELECT':
      return (
        <Select
          value={value || ''}
          onChange={(e) => onValueChange(__identifier, 'value', e.target.value)}
          fullWidth
        >
          {parameter.options?.map(opt => (
            <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
          ))}
        </Select>
      );

    case 'DATE':
      return (
        <DatePicker
          value={value ? new Date(value) : null}
          onChange={(date) => onValueChange(__identifier, 'value', date?.toISOString())}
        />
      );

    default:
      return <Typography>{value || '-'}</Typography>;
  }
};
```

#### Multi-Line Table Support

```typescript
const DimensionParametersComponent = <T extends Group, R extends Parameter>({
  dimensionGroups,
  onValueChange,
  onRowAdd,
  onRowDelete,
  editMode = false,
  readOnly = false,
}: DimensionParametersComponentProps<T, R>) => {
  return (
    <Box>
      {dimensionGroups?.map((group) => (
        <Box key={group.__identifier} mb={3}>
          <Typography variant="h6">{group.name}</Typography>

          {group.multiLine ? (
            // Multi-line table layout
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    {group.rows?.[0]?.parameters?.map((param) => (
                      <TableCell key={param.__identifier}>{param.name}</TableCell>
                    ))}
                    {editMode && !readOnly && <TableCell>Actions</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {group.rows?.map((row) => (
                    <TableRow key={row.__identifier}>
                      {row.parameters?.map((param) => (
                        <TableCell key={param.__identifier}>
                          {renderParameterValue(param, editMode, onValueChange)}
                        </TableCell>
                      ))}
                      {editMode && !readOnly && (
                        <TableCell>
                          <IconButton
                            onClick={() => onRowDelete(group.__identifier, row.__identifier)}
                          >
                            <DeleteIcon />
                          </IconButton>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            // Single-line parameter list
            <Grid container spacing={2}>
              {group.parameters?.map((param) => (
                <Grid item xs={12} sm={6} key={param.__identifier}>
                  <Box>
                    <Typography variant="caption">{param.name}</Typography>
                    {renderParameterValue(param, editMode, onValueChange)}
                  </Box>
                </Grid>
              ))}
            </Grid>
          )}

          {editMode && !readOnly && group.multiLine && (
            <Button
              startIcon={<AddIcon />}
              onClick={() => onRowAdd(group.__identifier, group.templateParameters)}
            >
              Add Row
            </Button>
          )}
        </Box>
      ))}
    </Box>
  );
};
```

### Integration Example

```typescript
const EntityViewPage = () => {
  const [data, setData] = useState<EntityStored>();

  const handleValueChange = (
    identifier: string,
    propertyName: keyof ParameterInput,
    value: any
  ) => {
    setData((prev) => {
      if (!prev) return prev;

      return {
        ...prev,
        dimensionGroups: onValueChangeHelper(
          identifier,
          propertyName,
          value,
          prev.dimensionGroups
        ),
      };
    });
  };

  const handleRowAdd = (groupIdentifier: string, templateParameters: ParameterInput[]) => {
    setData((prev) => {
      if (!prev) return prev;

      return {
        ...prev,
        dimensionGroups: onRowAddHelper(
          groupIdentifier,
          templateParameters,
          prev.dimensionGroups
        ),
      };
    });
  };

  const handleRowDelete = (groupIdentifier: string, rowIdentifier: string) => {
    setData((prev) => {
      if (!prev) return prev;

      return {
        ...prev,
        dimensionGroups: onRowDeleteHelper(
          groupIdentifier,
          rowIdentifier,
          prev.dimensionGroups
        ),
      };
    });
  };

  return (
    <DimensionParametersComponent
      dimensionGroups={data?.dimensionGroups}
      onValueChange={handleValueChange}
      onRowAdd={handleRowAdd}
      onRowDelete={handleRowDelete}
      editMode={isEditMode}
      readOnly={isReadOnly}
    />
  );
};
```

---

## Error Interceptor Pattern

### Overview

Custom error handling system that intercepts specific error types and provides tailored user feedback without modifying core error handling logic.

### Use Cases

- Custom handling for validation errors (422)
- Business rule violation messages
- Graceful degradation for network errors
- Context-specific error transformations

### Implementation

#### Hook Registration

The generator emits the scaffold `src/custom/hooks/register-error-handler-interceptor.ts.default` with `registerErrorHandlerInterceptorHook(context)`. Copy it without `.default` and call it from the customizer. The key is `ERROR_HANDLER_INTERCEPTOR_INTERFACE_KEY` (value `'ErrorHandlerInterceptor'`), and the types come from `~/utilities/error-handling`; there is no `@judo/web-react` package.

```typescript
// src/custom/application-customizer.tsx
import type { BundleContext } from '@pandino/pandino-api';
import type { ApplicationCustomizer } from './interfaces';
import { registerErrorHandlerInterceptorHook } from './hooks/register-error-handler-interceptor';

export class DefaultApplicationCustomizer implements ApplicationCustomizer {
  async customize(context: BundleContext): Promise<void> {
    registerErrorHandlerInterceptorHook(context);
  }
}
```

#### Error Interceptor Hook

The hook is a React hook (it may call `useTranslation`, `useSnacks`, `useFaultDialog`) that returns `{ shouldInterceptError, interceptError }`. `shouldInterceptError(error, options)` decides, `interceptError(error, options, payload, dataPath)` handles; the interceptor runs before the default handling.

```typescript
// src/custom/hooks/register-error-handler-interceptor.ts
import type { BundleContext } from '@pandino/pandino-api';
import {
  ERROR_HANDLER_INTERCEPTOR_INTERFACE_KEY,
  type ErrorHandlerInterceptorHook,
  type ErrorHandlingOption,
} from '~/utilities/error-handling';
import { useFaultDialog } from '~/components/dialog';
import { useSnacks } from '~/hooks/useSnacks';

export function registerErrorHandlerInterceptorHook(context: BundleContext): void {
  context.registerService<ErrorHandlerInterceptorHook>(ERROR_HANDLER_INTERCEPTOR_INTERFACE_KEY, hook);
}

const hook: ErrorHandlerInterceptorHook = () => {
  const { showErrorSnack } = useSnacks();
  const openFaultDialog = useFaultDialog();

  return {
    shouldInterceptError: (error: any, options?: ErrorHandlingOption<any>) => {
      // Intercept business faults (HTTP 422) ...
      if (error.response?.status === 422) {
        return true;
      }
      // ... and 400 responses that carry an explicit code
      return error.response?.status === 400 && !!error.response?.data?.[0]?.code;
    },

    interceptError: (error: any, options?: ErrorHandlingOption<any>) => {
      const { response } = error;

      if (response?.status === 422) {
        // 422 body: { <faultObjectKey>: { <attribute>: value, ... } }
        const key = Object.keys(response.data)[0];
        openFaultDialog(key, response.data[key]);
        return;
      }

      // 400 body: [{ code, message, location }, ...]
      const first = response?.data?.[0];
      showErrorSnack(first?.message ?? `Error code: ${first?.code}`, { autoHideDuration: 5000 });
    },
  };
};
```

See [Frontend Error Handling](./error-handling.md) for the default handling matrix. Note the 422 fault body is keyed by the modeled fault object, not a `validationResults` list.

#### Validation Result Type

```typescript
interface ValidationResult {
  location: string;  // Field path
  code: string;      // Error code
  message: string;   // Translated error message (there is no `field` property)
}

interface BusinessError {
  code: string;
  title: string;
  details: string;
}
```

### Integration with Backend Errors

The interceptor reacts to the response shapes produced by the backend: validation errors as a list of `{ code, message, location }` (HTTP 400) and modeled faults as an object keyed by the fault (HTTP 422). How the backend produces them is project specific: the Java below is an example from one project (its own helper class, not a platform API). Use the platform's modeled faults and validation (see the backend docs) in new code.

```java
// Example project code (not platform API): helper that builds validation results
List<ValidationResult> validationResults = new ArrayList<>();
validationResults.add(ProjectExceptionUtils.createValidationResult("dateField", i18n.future_date_not_allowed()));
throw ProjectExceptionUtils.createValidationException(validationResults);
```

### Anti-pattern — do not blanket-classify generic 5xx as a specific subsystem fault

A **common bug** in custom interceptors: catching every HTTP 5xx and showing a domain-specific dialog (e.g. "Document converter is unavailable", "AI service is down"). This **masks unrelated server errors** and blames the wrong subsystem to the user.

**Wrong** — 5xx fall-through to a specific dialog:

```typescript
const isConverterUnavailable = (err: any, errors: ServerError[]): boolean => {
  const status = err?.response?.status;
  return (
    !!errors.find((e) => e.code === 'ConverterUnavailable') ||
    (typeof status === 'number' && status >= 500 && status < 600) // ← catch-all
  );
};

// Result: a NullPointerException in any unrelated operation → user sees
// "Document converter is unavailable".
```

**Right** — only attribute a subsystem dialog when the explicit backend code is present; let generic 5xx fall through to the framework default:

```typescript
const isExplicitConverterUnavailable = (errors: ServerError[]): boolean =>
  !!errors.find((e) => e.code === 'ConverterUnavailable');

shouldInterceptError: (error, opts) => {
  const errors = extractServerErrors(error);
  if (isKnownBusinessCode(errors)) return true;
  if (isHttpStatus(error, 403)) return true;
  if (isExplicitConverterUnavailable(errors)) return true;
  return false; // unrecognized 5xx → framework default handles it
},

interceptError: (error, opts) => {
  const errors = extractServerErrors(error);
  if (isExplicitConverterUnavailable(errors)) {
    openFaultDialog('converter', { title: '…', message: '…' });
    return;
  }
  // …other known codes…
},
```

**Rule of thumb**: each subsystem-specific dialog must be triggered ONLY by an explicit backend `code` value. HTTP status alone is not enough — a 500 can come from anywhere in the stack. If you want to show a generic "server error" dialog for unknown 5xx, add an `isGenericServerError` predicate and a separate `app.error.server.title` / `.message` i18n pair; do not reuse the converter dialog.

---

## Pure State Transformation Functions

### Overview

Immutable state transformation utilities that enable predictable state updates in React components without side effects.

### Use Cases

- Complex nested state updates
- Maintaining immutability in reducers
- Reusable state transformation logic
- Testing state transitions

### Implementation

#### Helper Functions

```typescript
// src/custom/hooks/utils/state-transformer.ts

/**
 * Updates a parameter value in nested dimension groups structure
 * Returns new array with immutable updates
 */
export function onValueChangeOnView(
  identifier: string,
  propertyName: keyof ParameterInput,
  value: any,
  dimensionGroups: DimensionGroupInput[],
): DimensionGroupInput[] {
  return dimensionGroups.map((group) => {
    // Handle multi-line groups with rows
    if (group.multiLine && group.rows) {
      const newRows = group.rows.map((row) => {
        const newParameters = row.parameters!.map((param) => {
          if (param.__identifier === identifier) {
            return { ...param, [propertyName]: value };
          }
          return param;
        });
        return { ...row, parameters: newParameters };
      });
      return { ...group, rows: newRows };
    }

    // Handle single-line groups with parameters
    if (group.parameters) {
      const newParameters = group.parameters.map((param) => {
        if (param.__identifier === identifier) {
          return { ...param, [propertyName]: value };
        }
        return param;
      });
      return { ...group, parameters: newParameters };
    }

    return group;
  });
}

/**
 * Adds a new row to a multi-line dimension group
 */
export function onRowAddOnView(
  groupIdentifier: string,
  templateParameters: ParameterInput[],
  dimensionGroups: DimensionGroupInput[],
): DimensionGroupInput[] {
  return dimensionGroups.map((group) => {
    if (group.__identifier === groupIdentifier && group.multiLine) {
      const newRow: RowInput = {
        __identifier: crypto.randomUUID(),
        parameters: templateParameters.map((template) => ({
          ...template,
          __identifier: crypto.randomUUID(),
          value: null,
        })),
      };

      return {
        ...group,
        rows: [...(group.rows || []), newRow],
      };
    }
    return group;
  });
}

/**
 * Deletes a row from a multi-line dimension group
 */
export function onRowDeleteOnView(
  groupIdentifier: string,
  rowIdentifier: string,
  dimensionGroups: DimensionGroupInput[],
): DimensionGroupInput[] {
  return dimensionGroups.map((group) => {
    if (group.__identifier === groupIdentifier && group.multiLine) {
      return {
        ...group,
        rows: group.rows?.filter((row) => row.__identifier !== rowIdentifier) || [],
      };
    }
    return group;
  });
}

/**
 * Resets all parameter values in dimension groups
 */
export function resetParameterValues(
  dimensionGroups: DimensionGroupInput[],
): DimensionGroupInput[] {
  return dimensionGroups.map((group) => {
    if (group.multiLine && group.rows) {
      return {
        ...group,
        rows: group.rows.map((row) => ({
          ...row,
          parameters: row.parameters!.map((param) => ({
            ...param,
            value: null,
          })),
        })),
      };
    }

    if (group.parameters) {
      return {
        ...group,
        parameters: group.parameters.map((param) => ({
          ...param,
          value: null,
        })),
      };
    }

    return group;
  });
}
```

#### Usage in Components

```typescript
const EntityEditPage = () => {
  const [data, setData] = useState<EntityStored>();

  const handleValueChange = (
    identifier: string,
    propertyName: keyof ParameterInput,
    value: any
  ) => {
    setData((prev) => {
      if (!prev?.dimensionGroups) return prev;

      return {
        ...prev,
        dimensionGroups: onValueChangeOnView(
          identifier,
          propertyName,
          value,
          prev.dimensionGroups
        ),
      };
    });
  };

  const handleReset = () => {
    setData((prev) => {
      if (!prev?.dimensionGroups) return prev;

      return {
        ...prev,
        dimensionGroups: resetParameterValues(prev.dimensionGroups),
      };
    });
  };

  return (
    <>
      <DimensionParametersComponent
        dimensionGroups={data?.dimensionGroups}
        onValueChange={handleValueChange}
        editMode
      />
      <Button onClick={handleReset}>Reset</Button>
    </>
  );
};
```

### Benefits

- **Immutability**: All transformations return new objects/arrays
- **Predictability**: Pure functions with no side effects
- **Testability**: Easy to unit test without mocking
- **Reusability**: Functions can be used across multiple components
- **Type Safety**: Full TypeScript support with generics

---

## IMaskInput Integration

### Overview

Integration pattern for IMask library to provide structured data input with masking, validation, and formatting.

The model attribute `textMask` is not read by the React generator: no generated widget applies it. The generated app only lists `react-imask` as a dependency. To get an input mask, register a custom implementation element for the field and use `IMaskInput` as shown here.

### Use Cases

- Phone number formatting
- Date input masking
- Currency formatting
- Custom number formats
- Pattern-based text input

### Installation

```bash
npm install imask react-imask
```

### Implementation

#### Custom IMask Component

```typescript
// src/custom/components/masked-input.tsx
import React from 'react';
import IMask from 'imask';
import { IMaskInput } from 'react-imask';
import { TextField, TextFieldProps } from '@mui/material';

interface MaskedInputProps {
  mask: string | RegExp | any;
  maskOptions?: any;
  onAccept?: (value: string, mask: any) => void;
  textFieldProps?: Omit<TextFieldProps, 'onChange' | 'value'>;
  value?: string;
}

export const MaskedInput: React.FC<MaskedInputProps> = ({
  mask,
  maskOptions = {},
  onAccept,
  textFieldProps,
  value,
}) => {
  return (
    <IMaskInput
      mask={mask}
      {...maskOptions}
      value={value}
      onAccept={onAccept}
      unmask={false}
      inputRef={(el: any) => el}
      overwrite
    >
      {(inputProps: any) => (
        <TextField
          {...textFieldProps}
          {...inputProps}
        />
      )}
    </IMaskInput>
  );
};
```

#### Phone Number Masking

```typescript
import { MaskedInput } from '~/custom/components/masked-input';

const PhoneInput = ({ value, onChange, ...props }) => {
  return (
    <MaskedInput
      mask="+{1} (000) 000-0000"
      value={value}
      onAccept={(maskedValue) => onChange(maskedValue)}
      textFieldProps={{
        label: 'Phone Number',
        fullWidth: true,
        ...props,
      }}
    />
  );
};
```

#### Currency Input

```typescript
const CurrencyInput = ({ value, onChange, ...props }) => {
  return (
    <MaskedInput
      mask={Number}
      maskOptions={{
        scale: 2,
        thousandsSeparator: ',',
        padFractionalZeros: true,
        normalizeZeros: true,
        radix: '.',
        mapToRadix: ['.'],
        min: 0,
        max: 999999999.99,
      }}
      value={value}
      onAccept={(maskedValue, maskInstance) => {
        onChange(maskInstance.unmaskedValue);
      }}
      textFieldProps={{
        label: 'Amount',
        fullWidth: true,
        InputProps: {
          startAdornment: '$',
        },
        ...props,
      }}
    />
  );
};
```

#### Date Input with Custom Format

```typescript
const DateInput = ({ value, onChange, ...props }) => {
  return (
    <MaskedInput
      mask="00/00/0000"
      maskOptions={{
        lazy: false,
        blocks: {
          DD: {
            mask: IMask.MaskedRange,
            from: 1,
            to: 31,
            maxLength: 2,
          },
          MM: {
            mask: IMask.MaskedRange,
            from: 1,
            to: 12,
            maxLength: 2,
          },
          YYYY: {
            mask: IMask.MaskedRange,
            from: 1900,
            to: 2999,
            maxLength: 4,
          },
        },
      }}
      value={value}
      onAccept={(maskedValue) => {
        // Convert MM/DD/YYYY to ISO date
        const [month, day, year] = maskedValue.split('/');
        if (month && day && year && year.length === 4) {
          const isoDate = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
          onChange(isoDate);
        }
      }}
      textFieldProps={{
        label: 'Date',
        fullWidth: true,
        placeholder: 'MM/DD/YYYY',
        ...props,
      }}
    />
  );
};
```

#### Custom Pattern Input

```typescript
// Social Security Number
const SSNInput = ({ value, onChange, ...props }) => {
  return (
    <MaskedInput
      mask="000-00-0000"
      value={value}
      onAccept={(maskedValue) => onChange(maskedValue)}
      textFieldProps={{
        label: 'SSN',
        fullWidth: true,
        type: 'password',
        ...props,
      }}
    />
  );
};

// Credit Card
const CreditCardInput = ({ value, onChange, ...props }) => {
  return (
    <MaskedInput
      mask="0000 0000 0000 0000"
      value={value}
      onAccept={(maskedValue) => onChange(maskedValue)}
      textFieldProps={{
        label: 'Credit Card',
        fullWidth: true,
        ...props,
      }}
    />
  );
};
```

### Hook Integration

Register masked inputs as custom components:

```typescript
// src/custom/application-customizer.tsx
export class DefaultApplicationCustomizer implements ApplicationCustomizer {
  async customize(context: BundleContext): Promise<void> {
    // Replace generated TextField with MaskedInput for phone fields
    context.registerService(
      CUSTOM_ATTRIBUTE_RENDERER_HOOK_INTERFACE_KEY,
      {
        shouldRender: (owner: any, attributeName: string) => {
          return attributeName === 'phoneNumber';
        },
        render: (owner: any, attributeName: string, value: any, editMode: boolean) => {
          return editMode ? (
            <PhoneInput
              value={value}
              onChange={(val) => owner.setFieldValue(attributeName, val)}
            />
          ) : (
            <Typography>{value}</Typography>
          );
        },
      },
      { component: 'EntityEditPage' }
    );
  }
}
```

---

## Cascade Loading Pattern

### Overview

Pattern for triggering dependent data loads when a field loses focus (blur event), commonly used for cascading dropdowns or dependent field updates.

**Real mechanism.** There is no `BlurActionHook` service and no `BLUR_ACTION_HOOK_INTERFACE_KEY`. Blur handling is part of the generated container action type: for each attribute marked for blur handling in the model the container hook type has an optional `on<Attribute>BlurAction(...)` handler (see `types.ts` of the generated container). Return it from the container or page hook created from the `register<Container>ActionsHook` scaffold (see [Action Hooks](./hooks/action-hooks.md)). The examples below show the cascade logic; `createCascadeLoadingHook` should return that handler function, and the `context.actions.*` calls are illustrative.

### Use Cases

- Cascading dropdowns (Country → State → City)
- Auto-loading related data
- Real-time validation with server lookup
- Dependent field calculations

### Implementation

#### Blur Action Hook

```typescript
// src/custom/hooks/cascade-loading-hook.ts
// Returns the handler to be used as on<Attribute>BlurAction in a container hook
export function createCascadeLoadingHook(
  ownerAttributeName: string,
  targetRelation: string,
  loadAction: (context: any) => Promise<void>
): { onBlurAction: (data: any, editMode: boolean, storeDiff: any, context: any) => Promise<void> } {
  return {
    onBlurAction: async (
      data: any,
      editMode: boolean,
      storeDiff: any,
      context: any
    ) => {
      // Only trigger in edit mode
      if (!editMode) return;

      // Check if the attribute has changed
      const currentValue = data?.[ownerAttributeName];
      const previousValue = storeDiff?.original?.[ownerAttributeName];

      if (currentValue && currentValue !== previousValue) {
        await loadAction(context);
      }
    },
  };
}
```

#### Registration

```typescript
// src/custom/application-customizer.tsx
// Use the container hook of the page that contains the field (see Action Hooks):
// return { onCountryBlurAction: countryBlurHook.onBlurAction, onStateBlurAction: stateBlurHook.onBlurAction };

export class DefaultApplicationCustomizer implements ApplicationCustomizer {
  async customize(context: BundleContext): Promise<void> {
    // Country → State cascade
    const countryBlurHook = createCascadeLoadingHook(
      'country',
      'states',
      async (hookContext) => {
        const { data, actions } = hookContext;

        if (data.country) {
          // Clear dependent fields
          actions.setFieldValue('state', null);
          actions.setFieldValue('city', null);

          // Load states for selected country
          const states = await actions.getRangeAction('states')({
            countryId: data.country.__signedIdentifier,
          });

          actions.setFieldValue('statesOptions', states.data);
        }
      }
    );

    context.registerService(
      BLUR_ACTION_HOOK_INTERFACE_KEY,
      countryBlurHook,
      {
        component: 'AddressFormComponent',
        attribute: 'country',
      }
    );

    // State → City cascade
    const stateBlurHook = createCascadeLoadingHook(
      'state',
      'cities',
      async (hookContext) => {
        const { data, actions } = hookContext;

        if (data.state) {
          // Clear dependent field
          actions.setFieldValue('city', null);

          // Load cities for selected state
          const cities = await actions.getRangeAction('cities')({
            stateId: data.state.__signedIdentifier,
          });

          actions.setFieldValue('citiesOptions', cities.data);
        }
      }
    );

    context.registerService(
      BLUR_ACTION_HOOK_INTERFACE_KEY,
      stateBlurHook,
      {
        component: 'AddressFormComponent',
        attribute: 'state',
      }
    );
  }
}
```

#### Auto-Loading Related Data

```typescript
// Load pricing when product is selected
const productBlurHook: BlurActionHook<OrderItemStored> = {
  onBlurAction: async (data, editMode, storeDiff, context) => {
    if (!editMode || !data.product) return;

    const { actions } = context;

    try {
      // Fetch product details with pricing
      const productDetails = await actions.getAction('product')();

      // Auto-fill price and tax rate
      actions.setFieldValue('unitPrice', productDetails.data.basePrice);
      actions.setFieldValue('taxRate', productDetails.data.taxRate);

      // Calculate total
      const quantity = data.quantity || 1;
      const total = productDetails.data.basePrice * quantity;
      actions.setFieldValue('total', total);

    } catch (error) {
      console.error('Failed to load product details:', error);
    }
  },
};
```

#### Server-Side Validation on Blur

```typescript
// Validate email availability using custom validation operation
const emailBlurHook: BlurActionHook<ServiceUserStored> = {
  onBlurAction: async (data, editMode, storeDiff, context) => {
    if (!editMode || !data.email) return;

    const { actions, showErrorDialog } = context;

    // Only check if email changed
    if (data.email === storeDiff?.original?.email) return;

    try {
      // ✅ CORRECT: Use custom validation operation via context actions
      const result = await actions.getAction('validateEmail')({ email: data.email });

      if (!result.data?.available) {
        showErrorDialog(
          'Email Already Registered',
          'This email address is already in use. Please use a different email.',
          'warning'
        );
        actions.setFieldError('email', 'Email already exists');
      } else {
        actions.setFieldError('email', undefined);
      }
    } catch (error) {
      console.error('Email validation failed:', error);
    }
  },
};
```

---

## PostRefresh Action Hook

### Overview

Hook that executes after data refresh operations, commonly used to synchronize UI state with server-side validation or computed fields.

**Real mechanism.** There is no `POST_REFRESH_ACTION_HOOK_INTERFACE_KEY` or `PostRefreshActionHook` type. The page and dialog hook types (`<Container>PageActionsExtended`) have an optional `post<RefreshAction>` handler (for example `postRefreshAction`), whose parameters are generated for the page. Return it from the page actions hook created from the `register<Page>ActionsHook` scaffold. The `context.actions.*` and snackbar helpers in the examples below are illustrative.

### Use Cases

- Displaying server-computed validation results
- Showing server-calculated totals
- Refreshing dependent UI elements
- Syncing status indicators

### Implementation

#### Hook Registration

```typescript
// src/custom/hooks/pages/registerEntityViewPageActionsHook.ts (from the scaffold)
const entityViewPageActionsHook: EntityViewPageActionsHook = (data, editMode, storeDiff, refresh, submit) => {
  return {
    postRefreshAction: async (...generatedParams) => {
      // Hook logic here
    },
  };
};
```

#### Display Server Validation Results

```typescript
const validationPostRefreshHook: PostRefreshActionHook<OrderStored> = {
  postRefreshAction: async (data, storeDiff, context) => {
    const { actions, showErrorDialog, showSuccessSnackbar } = context;

    // Check if server added validation messages
    if (data.validationResults && data.validationResults.length > 0) {
      const errorMessages = data.validationResults
        .map((result) => `${result.location}: ${result.message}`)
        .join('\n');

      showErrorDialog(
        'Validation Errors',
        errorMessages,
        'warning'
      );

      // Set field-level errors
      data.validationResults.forEach((result) => {
        actions.setFieldError(result.location, result.message);
      });
    } else {
      // Clear previous validation errors
      actions.clearFieldErrors();
      showSuccessSnackbar('Data validated successfully');
    }
  },
};
```

#### Update Calculated Fields

```typescript
const calculationPostRefreshHook: PostRefreshActionHook<InvoiceStored> = {
  postRefreshAction: async (data, storeDiff, context) => {
    const { actions } = context;

    // Server may have calculated totals, taxes, discounts
    // Update UI to reflect server calculations

    if (data.subtotal !== storeDiff?.original?.subtotal) {
      // Subtotal changed on server
      console.log('Subtotal updated by server:', data.subtotal);
    }

    if (data.taxAmount !== storeDiff?.original?.taxAmount) {
      // Tax recalculated
      console.log('Tax recalculated by server:', data.taxAmount);
    }

    // Trigger any dependent UI updates
    actions.triggerRecalculation?.();
  },
};
```

#### Status Synchronization

```typescript
const statusPostRefreshHook: PostRefreshActionHook<WorkflowEntityStored> = {
  postRefreshAction: async (data, storeDiff, context) => {
    const { showInfoSnackbar } = context;

    // Check if status changed on server (e.g., workflow progression)
    if (data.status !== storeDiff?.original?.status) {
      showInfoSnackbar(`Status changed to: ${data.status}`);

      // Update UI elements based on status
      const isLocked = data.status === 'APPROVED' || data.status === 'ARCHIVED';
      context.actions.setReadOnly?.(isLocked);
    }

    // Check if approval date was set
    if (data.approvedAt && !storeDiff?.original?.approvedAt) {
      showInfoSnackbar(`Approved by ${data.approvedBy?.name} on ${data.approvedAt}`);
    }
  },
};
```

#### Refresh Dependent Tables

```typescript
const dependentDataPostRefreshHook: PostRefreshActionHook<ParentEntityStored> = {
  postRefreshAction: async (data, storeDiff, context) => {
    const { actions } = context;

    // If parent entity changed, refresh child tables
    if (data.__version !== storeDiff?.original?.__version) {
      // Refresh all relation tables
      await Promise.all([
        actions.refreshTable?.('childEntities'),
        actions.refreshTable?.('relatedItems'),
        actions.refreshTable?.('attachments'),
      ]);
    }
  },
};
```

---

## Inline Dialog Creation Pattern

### Overview

Pattern for creating and associating nested objects without navigating away from the current page, using modal dialogs.

### Use Cases

- Creating new addresses inline when editing user
- Adding new products while creating order
- Quick creation of lookup values
- Multi-step form flows within dialogs

### Implementation

#### Dialog Hook

```typescript
// src/custom/hooks/inline-create-dialog-hook.ts
import { useState } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button } from '@mui/material';

export interface InlineCreateDialogConfig<T> {
  title: string;
  FormComponent: React.ComponentType<{
    data: T;
    validation: any;
    onDataChange: (data: T) => void;
    editMode: boolean;
  }>;
  createAction: (data: T) => Promise<T>;
  onSuccess: (created: T) => void;
  defaultData: () => T;
}

export function useInlineCreateDialog<T>(config: InlineCreateDialogConfig<T>) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<T>(config.defaultData());
  const [validation, setValidation] = useState<any>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleOpen = () => {
    setData(config.defaultData());
    setValidation({});
    setOpen(true);
  };

  const handleClose = () => {
    setOpen(false);
  };

  const handleCreate = async () => {
    setIsSubmitting(true);
    try {
      const created = await config.createAction(data);
      config.onSuccess(created);
      handleClose();
    } catch (error: any) {
      if (error.response?.data?.validationResults) {
        const errors: any = {};
        error.response.data.validationResults.forEach((result: any) => {
          errors[result.location] = result.message;
        });
        setValidation(errors);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // NOTE: a component defined inside the hook body gets a new type on every render, so React
  // unmounts and remounts the dialog (losing focus and internal state) whenever hook state changes.
  // Return the JSX element instead of a component.
  const dialogElement = (
    <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth>
      <DialogTitle>{config.title}</DialogTitle>
      <DialogContent>
        <config.FormComponent
          data={data}
          validation={validation}
          onDataChange={setData}
          editMode
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button
          onClick={handleCreate}
          variant="contained"
          disabled={isSubmitting}
        >
          Create
        </Button>
      </DialogActions>
    </Dialog>
  );

  return {
    open: handleOpen,
    dialog: dialogElement, // render as {addressDialog.dialog}, not {addressDialog.dialog}
  };
}
```

#### Usage Example

```typescript
// src/pages/user-edit.tsx
import { useInlineCreateDialog } from '~/custom/hooks/inline-create-dialog-hook';
import { AddressFormComponent } from '~/components/address-form';

const UserEditPage = () => {
  const [userData, setUserData] = useState<UserStored>();

  const addressDialog = useInlineCreateDialog({
    title: 'Create New Address',
    FormComponent: AddressFormComponent,
    createAction: async (addressData) => {
      return await judoService.createAddress(addressData);
    },
    onSuccess: (createdAddress) => {
      // Associate address with user
      setUserData((prev) => ({
        ...prev!,
        address: createdAddress,
      }));
    },
    defaultData: () => ({
      street: '',
      city: '',
      state: '',
      zipCode: '',
      country: '',
    }),
  });

  return (
    <>
      <Grid container spacing={2}>
        <Grid item xs={12}>
          <Box display="flex" alignItems="center" gap={2}>
            <Typography variant="h6">Address</Typography>
            <Button
              startIcon={<AddIcon />}
              onClick={addressDialog.open}
              variant="outlined"
              size="small"
            >
              Create New Address
            </Button>
          </Box>
        </Grid>

        {userData?.address && (
          <Grid item xs={12}>
            <Card>
              <CardContent>
                <Typography>{userData.address.street}</Typography>
                <Typography>
                  {userData.address.city}, {userData.address.state} {userData.address.zipCode}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        )}
      </Grid>

      {addressDialog.dialog}
    </>
  );
};
```

#### Multi-Step Inline Creation

```typescript
const orderItemDialog = useInlineCreateDialog({
  title: 'Add Order Item',
  FormComponent: ({ data, validation, onDataChange, editMode }) => {
    const [step, setStep] = useState(0);

    return (
      <Box>
        {step === 0 && (
          <ProductSelectionStep
            value={data.product}
            onChange={(product) => {
              onDataChange({ ...data, product });
              setStep(1);
            }}
          />
        )}

        {step === 1 && (
          <QuantityPriceStep
            data={data}
            validation={validation}
            onChange={onDataChange}
          />
        )}
      </Box>
    );
  },
  createAction: async (itemData) => {
    return await judoService.createOrderItem(itemData);
  },
  onSuccess: (createdItem) => {
    setOrderData((prev) => ({
      ...prev!,
      items: [...(prev!.items || []), createdItem],
    }));
  },
  defaultData: () => ({
    product: null,
    quantity: 1,
    unitPrice: 0,
  }),
});
```

---

## Table Row Highlighting System

### Overview

Declarative system for applying conditional styling to table rows based on data values or custom logic.

### Use Cases

- Highlighting overdue items
- Color-coding by status
- Warning indicators for thresholds
- Priority-based styling

### Implementation

#### Hook Interface

The real API is in `~/theme/table-row-highlighting` (`src/theme/table-row-highlighting.ts`): `TABLE_ROW_HIGHLIGHTING_HOOK_INTERFACE_KEY` and `type TableRowHighlightingHook<T> = () => () => RowStylerConfigured<T>[]`, where each entry is `{ name, label, condition(params: GridRowClassNameParams<T>), backgroundColor?, fontColor? }`. The hook is registered with the service property `component` set to the table component name. Styling is limited to background and font colour (the generated code always derives the background colours for the light theme, see [Table Hooks](./hooks/table-hooks.md)); `shouldHighlight`/`getHighlightStyle` with arbitrary CSS, borders or row index do not exist. See [Table Hooks](./hooks/table-hooks.md).

```typescript
import {
  TABLE_ROW_HIGHLIGHTING_HOOK_INTERFACE_KEY,
  type TableRowHighlightingHook,
} from '~/theme/table-row-highlighting';
```

#### Registration

```typescript
// src/custom/application-customizer.tsx
export class DefaultApplicationCustomizer implements ApplicationCustomizer {
  async customize(context: BundleContext): Promise<void> {
    // Highlight overdue tasks
    const overdueHighlightHook: TableRowHighlightingHook<TaskStored> = () => () => [
      {
        name: 'overdue',
        label: 'Overdue',
        backgroundColor: '#ffebee',
        condition: ({ row }) => !!row.dueDate && row.status !== 'COMPLETED' && new Date(row.dueDate) < new Date(),
      },
    ];

    context.registerService<TableRowHighlightingHook<TaskStored>>(
      TABLE_ROW_HIGHLIGHTING_HOOK_INTERFACE_KEY,
      overdueHighlightHook,
      { component: 'TaskTableComponent' }
    );

    // Highlight by status: several stylers in one hook
    const statusHighlightHook: TableRowHighlightingHook<OrderStored> = () => () => [
      { name: 'pending', label: 'Pending', backgroundColor: '#fff3e0', condition: ({ row }) => row.status === 'PENDING' },
      { name: 'processing', label: 'Processing', backgroundColor: '#e3f2fd', condition: ({ row }) => row.status === 'PROCESSING' },
      { name: 'completed', label: 'Completed', backgroundColor: '#e8f5e9', condition: ({ row }) => row.status === 'COMPLETED' },
      { name: 'cancelled', label: 'Cancelled', backgroundColor: '#fce4ec', condition: ({ row }) => row.status === 'CANCELLED' },
    ];

    context.registerService<TableRowHighlightingHook<OrderStored>>(
      TABLE_ROW_HIGHLIGHTING_HOOK_INTERFACE_KEY,
      statusHighlightHook,
      { component: 'OrderTableComponent' }
    );
  }
}
```

#### Priority-Based Highlighting

```typescript
const priorityHighlightHook: TableRowHighlightingHook<IssueStored> = () => () => [
  { name: 'critical', label: 'Critical', backgroundColor: '#ffebee', fontColor: '#d32f2f', condition: ({ row }) => row.priority === 'CRITICAL' },
  { name: 'high', label: 'High', backgroundColor: '#fff3e0', condition: ({ row }) => row.priority === 'HIGH' },
];
```

#### Threshold-Based Highlighting

```typescript
const inventoryHighlightHook: TableRowHighlightingHook<ProductStored> = () => () => [
  { name: 'out-of-stock', label: 'Out of stock', backgroundColor: '#ffebee', fontColor: '#c62828', condition: ({ row }) => row.currentStock === 0 },
  { name: 'low-stock', label: 'Low stock', backgroundColor: '#fff3e0', fontColor: '#e65100', condition: ({ row }) => row.currentStock > 0 && row.currentStock / row.maxStock <= 0.2 },
];
```

Stylers are evaluated per row; define the most specific conditions so only one applies to a row.

---

## Custom Component Replacement

### Overview

Replacement of model-designated UI elements with custom implementations while maintaining JUDO integration.

### Use Cases

- Complex custom layouts
- Third-party component integration
- Specialized visualizations
- Custom interaction patterns

### Implementation

#### Component Replacement Hook

There is no generic `CUSTOM_COMPONENT_HOOK_INTERFACE_KEY` or `CustomComponentHook`. A custom implementation is a visual element of the model that the generator exposes as an extension point: register an `FC` under `CUSTOM_VISUAL_ELEMENT_INTERFACE_KEY` (from `~/custom`) with the service property `component` set to the per-element key generated in the container's `customization.ts`. The scaffold `src/custom/hooks/custom-implementations/register<Container>CustomImplementations.tsx.default` is generated for containers that have such elements and contains one `register<Interface>CustomImplementation(context)` function per element with the correct proxy props type (`GenericProxyProps`, `TableProxyProps`, `LinkProxyProps` from `~/custom`). The element is created in the ESM UI model as a custom implementation widget, not by replacing arbitrary generated components.

Date, time and timestamp attributes are `Date` objects in the generated TypeScript types and services (the serializer converts the REST strings with `new Date(...)`), not strings. Compare dates in custom code as `Date` values (for example by calendar day), not as ISO strings.

```typescript
// from the scaffold
export function registerMyElementCustomImplementation(context: BundleContext) {
  context.registerService<FC<GenericProxyProps>>(CUSTOM_VISUAL_ELEMENT_INTERFACE_KEY, myElementCustomImplementation, {
    component: MY_ELEMENT_COMPONENT_INTERFACE_KEY,
  });
}
```

Call the register function from `application-customizer.tsx`. The examples that follow show the content of such a component; their `actions.*` props are illustrative and the real props are those of the proxy props type in the scaffold.

The proxy of a custom relation element receives `ownerData`, `isOwnerLoading`, `actions` and `editMode`, but no refresh counter. The generated pages and containers pass a `refreshCounter` (`pages/index.tsx.hbs`, `containers/page.tsx.hbs`), but the relation proxy does not; how a custom list should detect a page refresh is *verify* (re-rendering on a new `ownerData` object is the observed behaviour).

#### Custom Dashboard Example

```typescript
// src/custom/components/custom-dashboard.tsx
import React, { useEffect, useState } from 'react';
import { Grid, Card, CardContent, Typography } from '@mui/material';
import { BarChart, PieChart } from '@mui/x-charts';

export const CustomDashboard: React.FC<any> = ({ actions, data }) => {
  const [metrics, setMetrics] = useState<any>(null);

  useEffect(() => {
    loadMetrics();
  }, []);

  const loadMetrics = async () => {
    try {
      const response = await actions.getMetrics();
      setMetrics(response.data);
    } catch (error) {
      console.error('Failed to load metrics:', error);
    }
  };

  return (
    <Grid container spacing={3}>
      <Grid item xs={12} md={3}>
        <Card>
          <CardContent>
            <Typography variant="h6">Total Sales</Typography>
            <Typography variant="h3">
              ${metrics?.totalSales?.toLocaleString() || 0}
            </Typography>
          </CardContent>
        </Card>
      </Grid>

      <Grid item xs={12} md={3}>
        <Card>
          <CardContent>
            <Typography variant="h6">Active Orders</Typography>
            <Typography variant="h3">
              {metrics?.activeOrders || 0}
            </Typography>
          </CardContent>
        </Card>
      </Grid>

      <Grid item xs={12} md={6}>
        <Card>
          <CardContent>
            <Typography variant="h6">Sales by Category</Typography>
            {metrics?.salesByCategory && (
              <PieChart
                series={[
                  {
                    data: metrics.salesByCategory.map((item: any) => ({
                      id: item.category,
                      value: item.amount,
                      label: item.category,
                    })),
                  },
                ]}
                height={300}
              />
            )}
          </CardContent>
        </Card>
      </Grid>

      <Grid item xs={12}>
        <Card>
          <CardContent>
            <Typography variant="h6">Monthly Revenue</Typography>
            {metrics?.monthlyRevenue && (
              <BarChart
                xAxis={[{ scaleType: 'band', data: metrics.monthlyRevenue.map((m: any) => m.month) }]}
                series={[{ data: metrics.monthlyRevenue.map((m: any) => m.revenue) }]}
                height={400}
              />
            )}
          </CardContent>
        </Card>
      </Grid>
    </Grid>
  );
};
```

#### Custom Gantt Chart Example

```typescript
// src/custom/components/custom-gantt-chart.tsx
import React from 'react';
import { Gantt, Task } from 'gantt-task-react';
import 'gantt-task-react/dist/index.css';

export const CustomGanttChart: React.FC<any> = ({ data, actions }) => {
  const tasks: Task[] = data?.tasks?.map((task: any) => ({
    start: new Date(task.startDate),
    end: new Date(task.endDate),
    name: task.name,
    id: task.__signedIdentifier,
    type: 'task',
    progress: task.progress || 0,
    dependencies: task.dependencies?.map((d: any) => d.__signedIdentifier) || [],
  })) || [];

  const handleTaskChange = async (task: Task) => {
    try {
      await actions.updateTask({
        __signedIdentifier: task.id,
        startDate: task.start.toISOString(),
        endDate: task.end.toISOString(),
        progress: task.progress,
      });
    } catch (error) {
      console.error('Failed to update task:', error);
    }
  };

  return (
    <Box p={2}>
      <Typography variant="h5" gutterBottom>
        Project Timeline
      </Typography>
      {tasks.length > 0 ? (
        <Gantt
          tasks={tasks}
          onDateChange={handleTaskChange}
          onProgressChange={handleTaskChange}
          viewMode="Day"
        />
      ) : (
        <Typography>No tasks to display</Typography>
      )}
    </Box>
  );
};
```

#### Integration with JUDO Actions

Custom components receive JUDO context and actions:

```typescript
interface CustomComponentProps {
  // Current data
  data: any;

  // JUDO actions
  actions: {
    refresh: () => Promise<void>;
    getAction: (actionName: string) => (...args: any[]) => Promise<any>;
    getRangeAction: (relationName: string) => (...args: any[]) => Promise<any>;
    setFieldValue: (field: string, value: any) => void;
    setFieldError: (field: string, error?: string) => void;
  };

  // Navigation
  navigate: (path: string) => void;

  // Dialogs
  showErrorDialog: (title: string, message: string, severity?: string) => void;
  showSuccessSnackbar: (message: string) => void;
  showInfoSnackbar: (message: string) => void;

  // Other context
  editMode: boolean;
  validation: Record<string, string>;
  storeDiff: { original: any; current: any };
}
```

##### Generated relation service methods

For a relation `<rel>` on class `<Class>` the generated service (`<Class>ServiceImpl`, from `~/services/data-api/rest`) has these methods, each present only when the relation allows it. `owner` must carry `__signedIdentifier`; `selected` items are serialized as references.

| Method | Present when | Signature |
|---|---|---|
| `getRangeFor<Rel>` | relation has a range | `(owner?, queryCustomizer?, headers?) => Promise<JudoRestResponse<Array<Target>>>`. Backs the range dialog and autocomplete. |
| `set<Rel>` | settable | `(owner, selected: Target \| Array<Target>) => Promise<JudoRestResponse<void>>`. Replaces the relation; collections take an array. |
| `unset<Rel>` | unsettable (optional single relation) | `(owner) => Promise<JudoRestResponse<void>>`. This is the "clear" for a single relation. |
| `add<Rel>` | collection, addable | `(owner, selected: Array<Target>) => Promise<JudoRestResponse<void>>` |
| `remove<Rel>` | collection, removable | `(owner, selected: Array<Target>) => Promise<JudoRestResponse<void>>` |

The generated `remove<Rel>` posts the unserialized `selected` objects as the request body, although a serialized `input` array is computed in the same method.

There is no `clear` method for a collection; call `set<Rel>(owner, [])` only if the relation is settable (verify on the generated service). Failures throw an `AxiosError` whose `data` is a `FeedbackItem` list (400, 401, 403).

The nested and access-relation methods in the generated code do not match their interface:

- The single-valued nested `get<Rel>` implementation omits the `headers` parameter that the interface declares.
- The relation `update` implementation takes a full `Stored` object, but the interface declares `Partial<Stored>`.
- The nested `unset<Rel>` implementation takes only `owner`, but the interface declares `(owner, target)`.
- The relation service interface declares `queryCustomizer` of nested `getRangeFor<Rel>` as required, while its implementation and the class service declare it optional.
- The generator's import helper for access relation services dereferences every target operation's input without a null check, so generation can fail with a null pointer error for relation targets with an operation that has no input.

Workaround: pass a full stored object to `update` and pass an explicit query customizer to `getRangeFor<Rel>`.

---

## Configuration Patterns

### Overview

Centralized configuration for timing, defaults, and behavior customization.

### Use Cases

- Debounce/throttle timing
- Default page sizes
- Retry configurations
- Feature flags
- API endpoints

### Implementation

#### Configuration File

```typescript
// src/custom/config/app-config.ts

export const AppConfig = {
  // Timing configurations
  timing: {
    debounceMs: 300,
    throttleMs: 1000,
    autoSaveDelayMs: 2000,
    tooltipDelayMs: 500,
    snackbarDurationMs: 3000,
  },

  // Table configurations
  table: {
    defaultPageSize: 10,
    pageSizeOptions: [10, 25, 50, 100],
    maxSelectableRows: 1000,
  },

  // Validation configurations
  validation: {
    minPasswordLength: 8,
    maxFileSize: 10 * 1024 * 1024, // 10MB
    allowedFileTypes: ['.pdf', '.doc', '.docx', '.xls', '.xlsx'],
  },

  // API configurations
  api: {
    baseUrl: import.meta.env.VITE_API_DEFAULT_BASE_URL, // required frontend env var
    timeout: 30000, // example value for your own client code; the generated service layer sets no request timeout
    retryAttempts: 3,
    retryDelayMs: 1000,
  },

  // Feature flags
  features: {
    enableAdvancedSearch: true,
    enableBulkOperations: true,
    enableExport: true,
    enableRealTimeUpdates: false,
  },

  // UI preferences
  ui: {
    defaultTheme: 'light',
    dateFormat: 'MM/DD/YYYY',
    timeFormat: 'HH:mm:ss',
    currencySymbol: '$',
    decimalPlaces: 2,
  },
};

export type AppConfigType = typeof AppConfig;
```

#### Using Configuration in Hooks

```typescript
// src/custom/hooks/debounced-search-hook.ts
import { useDebouncedCallback } from 'use-debounce';
import { AppConfig } from '~/custom/config/app-config';

export function useDebouncedSearch(searchFn: (query: string) => Promise<void>) {
  const debounced = useDebouncedCallback(
    searchFn,
    AppConfig.timing.debounceMs
  );

  return debounced;
}
```

#### Environment-Specific Configuration

```typescript
// src/custom/config/app-config.ts
const getEnvironmentConfig = () => {
  const env = import.meta.env.MODE;

  switch (env) {
    case 'production':
      return {
        api: {
          baseUrl: 'https://api.production.com',
          timeout: 30000,
          retryAttempts: 3,
        },
        features: {
          enableAdvancedSearch: true,
          enableRealTimeUpdates: true,
        },
        logging: {
          level: 'error',
        },
      };

    case 'staging':
      return {
        api: {
          baseUrl: 'https://api.staging.com',
          timeout: 30000,
          retryAttempts: 2,
        },
        features: {
          enableAdvancedSearch: true,
          enableRealTimeUpdates: true,
        },
        logging: {
          level: 'warn',
        },
      };

    default: // development
      return {
        api: {
          baseUrl: 'http://localhost:8181/api',
          timeout: 60000,
          retryAttempts: 1,
        },
        features: {
          enableAdvancedSearch: true,
          enableRealTimeUpdates: false,
        },
        logging: {
          level: 'debug',
        },
      };
  }
};

export const AppConfig = {
  ...baseConfig,
  ...getEnvironmentConfig(),
};
```

#### Configuration Hook

```typescript
// src/custom/hooks/use-config.ts
import { useContext, createContext } from 'react';
import { AppConfig, AppConfigType } from '~/custom/config/app-config';

const ConfigContext = createContext<AppConfigType>(AppConfig);

export const ConfigProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <ConfigContext.Provider value={AppConfig}>
      {children}
    </ConfigContext.Provider>
  );
};

export const useConfig = () => {
  return useContext(ConfigContext);
};

// Usage in components
const MyComponent = () => {
  const config = useConfig();

  const handleSearch = useDebouncedCallback(
    async (query: string) => {
      // Search logic
    },
    config.timing.debounceMs
  );

  return <TextField onChange={(e) => handleSearch(e.target.value)} />;
};
```

#### Dynamic Configuration Updates

```typescript
// src/custom/config/config-manager.ts
import { create } from 'zustand';
import { AppConfig, AppConfigType } from './app-config';

interface ConfigStore {
  config: AppConfigType;
  updateConfig: (updates: Partial<AppConfigType>) => void;
  resetConfig: () => void;
}

export const useConfigStore = create<ConfigStore>((set) => ({
  config: AppConfig,

  updateConfig: (updates) =>
    set((state) => ({
      config: {
        ...state.config,
        ...updates,
      },
    })),

  resetConfig: () =>
    set({ config: AppConfig }),
}));

// Usage
const SettingsPage = () => {
  const { config, updateConfig } = useConfigStore();

  const handleThemeChange = (theme: string) => {
    updateConfig({
      ui: {
        ...config.ui,
        defaultTheme: theme,
      },
    });
  };

  return (
    <Select value={config.ui.defaultTheme} onChange={(e) => handleThemeChange(e.target.value)}>
      <MenuItem value="light">Light</MenuItem>
      <MenuItem value="dark">Dark</MenuItem>
    </Select>
  );
};
```

---

## Date and Time Field Semantics (Same-Day Guard)

JUDO deserializes model attributes by their ESM type, and the runtime `Date` you receive differs by type. This is a frequent source of "it shows as happening now, but on the wrong day" bugs.

| ESM type | Deserializer (`data-api/rest/serialization.ts`) | Runtime `Date` you get |
|----------|--------------------------------------------------|------------------------|
| `Time` | `serviceTimeToUiTime` = `parse(str, 'HH:mm:ss', new Date())` | **Today's date** at the given time-of-day; only the time-of-day is meaningful |
| `Date` | `serviceDateToUiDate` = `new Date(str)` | The real **calendar day** (midnight) |
| `Timestamp` | `serviceDateToUiDate` | Full instant |

### Pitfall

Two `Time` fields (e.g. `startTime`, `endTime`) and a derived "now" `Time` (e.g. `currentTime`) are all pinned to **today**. Comparing them tells you the time-of-day relationship **only** — it says nothing about which day the record is for. A record scheduled for another day still gets a `currentTime` that lands inside its `[startTime, endTime]` window, so a naive comparison marks it "currently active/running".

### Rule

Never decide "is this happening now / today" from `Time` fields alone. Gate on the record's `Date` field being the same calendar day as now:

```typescript
export function isSameCalendarDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// "running now" only when the record's day is today AND the time-of-day is inside the window.
// `now` here is a Time field (e.g. currentTime) — already pinned to today by the deserializer.
const isRunning =
  now != null &&
  isSameCalendarDay(recordDate /* Date */, now) &&
  now.getTime() >= startTime.getTime() &&
  now.getTime() <= endTime.getTime();
```

Keep this in a small pure module so it is unit-testable without a DOM, and add a regression test for the "another day, time-of-day inside the window → NOT running" case.

**Real example**: `park_here` `UserActiveReservationsCard` — `startTime`/`endTime`/`currentTime` are `Time`, `date` is `Date`. `computeReservationTimeline(reservationDate, start, end, now)` gates the live "running now" treatment (and the "starts in…" minute hint) on `isSameCalendarDay`, so a future-day reservation is never shown as running.

---

## Best Practices

### General Guidelines

1. **Immutability**: Always use immutable update patterns (spread operators, map/filter/reduce)
2. **Type Safety**: Leverage TypeScript generics for reusable components
3. **Error Handling**: Implement comprehensive error boundaries and fallbacks
4. **Performance**: Use React.memo, useMemo, useCallback for expensive operations
5. **Testing**: Write unit tests for pure transformation functions
6. **Documentation**: Document complex patterns with inline comments

### Hook Registration Best Practices

1. **Specificity**: Use precise component filters to avoid unintended side effects
2. **Async Handling**: Always handle promise rejections in async hooks
3. **Cleanup**: Implement cleanup logic for subscriptions and timers
4. **Dependencies**: Declare all dependencies in useEffect hooks

### Component Patterns

1. **Composition**: Prefer composition over inheritance
2. **Single Responsibility**: Each component should have one clear purpose
3. **Prop Drilling**: Use context or state management for deep prop passing
4. **Lazy Loading**: Code-split large components with React.lazy()

### State Management

1. **Colocation**: Keep state as close as possible to where it's used
2. **Derived State**: Compute derived values instead of storing them
3. **Normalization**: Normalize nested data structures for easier updates
4. **Optimistic Updates**: Update UI immediately, rollback on errors

---

## Action and Logic Hooks

This section describes patterns for customizing UI behavior at a fine-grained level, such as overriding action logic and dynamically filtering dropdowns. These hooks are typically enabled via the **Model-Driven "Opt-In"** pattern.

### Page and Container Action Hooks

-   **Overview:** Overrides the business logic of actions (button clicks, lifecycle events) at either a generic "container" level or a more specific "page" level (which takes precedence).
-   **Implementation:** An action hook is registered through the generated scaffold (e.g., for `VIEW_GALAXY_VIEW_CONTAINER_ACTIONS_HOOK_INTERFACE_KEY` for a container or `<PAGE>_ACTIONS_HOOK_INTERFACE_KEY` for a page). The hook returns an object with implementations for specific action methods, like `postRefreshAction`.

### Dynamic Enumeration Filtering

-   **Overview:** Dynamically filters the list of options in a dropdown field based on the current values of other fields in the same form.
-   **Implementation:** A container action hook provides a `filter<FieldName>Options` method. This method receives the current form `data` and the original `options` array and returns a new, filtered array of options to display.

---

## Advanced Theming and Rendering

These patterns provide fine-grained control over the look and feel of the application, allowing for customizations that go far beyond a global theme.

### Component-Scoped Theming (Sub-Themes)

-   **Overview:** Applies a unique set of styling overrides (a "sub-theme") to a specific component or a distinct part of the component tree.
-   **Implementation:** A `SubThemeHook` is registered with a unique name. This hook returns a theme fragment with `styleOverrides` for specific MUI components. The generated widgets that have a `subTheme` set in the model are wrapped in `SubThemeWrapper subTheme="..."`, which looks the hook up by its `name` property (see [Theming](./theming.md)).

### Table Column Customization

-   **Overview:** Replaces the default rendering of a specific table column with a custom component, ideal for displaying icons, badges, or complex data.
-   **Implementation:** A `ColumnCustomizerHook` is registered, targeted at a specific `component` (table name) and `column`. The hook returns a new column definition, typically overriding the `renderCell` function.

---

## Layout and Navigation Customization

These patterns focus on high-level customization of the application's layout, navigation behavior, and context management.

### Table "Sidekick" Component

-   **Overview:** Injects a custom React component directly above a specific table, commonly used for creating custom filter UIs or charts.
-   **Implementation:** A custom component is registered as a "sidekick" for a specific table. It receives `SidekickComponentProps`, including an `onFiltersChange` callback that allows it to control the filtering of the table below it.

### Dynamic Menu Customization

-   **Overview:** Programmatically modifies the main application navigation menu at runtime.
-   **Implementation:** A `MenuItemsCustomizerHook` receives the generated `menuItems` array and returns a new, modified array, allowing for items to be added, removed, or reordered.

### Context-Aware Multi-Tenancy Patterns

These patterns work together to create a context-aware frontend, which is essential for multi-tenancy. The frontend becomes responsible for maintaining the user's context (e.g., the currently selected tenant) and communicating it to the backend with every request.

-   **API Request Header Enrichment:** Uses an `axios` request interceptor to enrich every outgoing API request with the current context (e.g., a `tenantId` read from the URL). The interceptor injects a custom `X-Judo-RequestParameters` HTTP header, which the backend then uses for model-driven filtering.
-   **Navigation State Preservation:** Uses a `NavigationInterceptor` to automatically preserve URL query parameters (like `tenantId`) across all page navigations, ensuring the user's context is never lost.

_For a complete picture of how these frontend patterns enable secure, backend data filtering, see [Architectural Patterns](../backend/architectural-patterns.md)._

## Custom Attachments: Token Flow

Generated `fileHandling` helpers (`downloadFile`, `uploadFile`, `exportFile`, `extractFileNameFromToken`) wrap the two-phase token flow described in the [Backend Platform Behavior Reference](../backend/platform-behavior-reference.md#client-side-of-the-upload-token-flow): request `~upload-token`, post multipart with `X-Token`; download with `?disposition=inline|attachment`.

## Related Documentation

- [Frontend Hooks Overview](./hooks/README.md)
- [Data Hooks](./hooks/data-hooks.md)
- [Table Hooks](./hooks/table-hooks.md)
- [Action Hooks](./hooks/action-hooks.md)
- [Validation Hooks](./hooks/validation-hooks.md)
- [Theming](./theming.md)
- [i18n](./i18n.md)
