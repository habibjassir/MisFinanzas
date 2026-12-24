// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App.js';
import { createMemoryRepository } from '../../storage/repository.js';
import { createSampleSnapshot } from '../../storage/seed.js';
import type { FinanceSnapshot } from '../../storage/types.js';
import { deleteCloudAccount, getTurnstileSiteKey } from '../../sync/supabaseClient.js';
import { SettingsView } from '../views/SettingsView.js';

function createSnapshotWithPrefs(
  overrides: Partial<FinanceSnapshot['preferences']> = {},
): FinanceSnapshot {
  const sample = createSampleSnapshot();
  return {
    ...sample,
    preferences: {
      ...sample.preferences,
      ...overrides,
    },
  };
}

describe('App integration flows', () => {
  beforeEach(() => {
    document.documentElement.dataset.finish = '';
    document.documentElement.dataset.theme = '';
    document.documentElement.lang = 'es';

    if (typeof window.matchMedia !== 'function') {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation((query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        })),
      });
    }
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    cleanup();
  });

  it('opens the onboarding tour on first load and completes it', async () => {
    const repo = createMemoryRepository(createSampleSnapshot());
    render(<App repository={repo} />);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Control diario en una pantalla')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
    expect(await within(dialog).findByText('Registro rápido en texto libre')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
    expect(await within(dialog).findByText('Cuentas y patrimonio claros')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
    expect(await within(dialog).findByText('Todo permanece en tu dispositivo')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Explorar con ejemplos' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const saved = await repo.loadSnapshot();
    expect(saved.preferences.tourCompleted).toBe(true);
    expect(saved.preferences.isSampleData).toBe(true);
  });

  it('records a category expense from CalculatorModal and shows it in Calendar', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    const foodTile = await screen.findByRole('button', { name: /Comida/i });
    expect(foodTile).toHaveTextContent('485.000');

    fireEvent.click(foodTile);

    const dialog = await screen.findByRole('dialog');
    const exprInput = within(dialog).getByRole('textbox', { name: /Importe total/i });
    fireEvent.change(exprInput, { target: { value: '20000+15000' } });

    expect(within(dialog).getByText(/35\.000/)).toBeInTheDocument();

    const noteInput = within(dialog).getByLabelText(/Nota/i);
    fireEvent.change(noteInput, { target: { value: 'Cena rapida' } });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar movimiento' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Comida/i })).toHaveTextContent('520.000');
    });

    const saved = await repo.loadSnapshot();
    const addedTx = saved.transactions.find((tx) => tx.description === 'Cena rapida');
    expect(addedTx).toBeDefined();
    expect(addedTx?.amount.minorUnits).toBe(35000);
    expect(addedTx?.categoryId).toBe('food');

    const calendarButtons = screen.getAllByRole('button', { name: 'Calendario' });
    fireEvent.click(calendarButtons[0]!);

    expect(await screen.findByText('Cena rapida')).toBeInTheDocument();
    expect(screen.getByText(/35\.000/)).toBeInTheDocument();
  });

  it('parses and records a USD entry from QuickEntryModal', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });

    const quickEntryButtons = screen.getAllByRole('button', { name: /Registro rápido/i });
    fireEvent.click(quickEntryButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByLabelText('Describe el movimiento');
    fireEvent.change(input, { target: { value: '250 usd aporte broker' } });

    expect(within(dialog).getByText('Broker ETF')).toBeInTheDocument();
    expect(within(dialog).getByText(/250,00/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Registrar movimiento' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const saved = await repo.loadSnapshot();
    const brokerTx = saved.transactions.find(
      (tx) => tx.amount.currency === 'USD' && tx.amount.minorUnits === 25000,
    );
    expect(brokerTx).toBeDefined();
    expect(brokerTx?.accountId).toBe('acc-broker-usd');
    expect(brokerTx?.description.toLowerCase()).toContain('aporte');
  });

  it('switches finish, theme, and language in Settings and updates document datasets', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });

    const settingsButtons = screen.getAllByRole('button', { name: 'Ajustes' });
    fireEvent.click(settingsButtons[0]!);

    await screen.findByRole('heading', { name: 'Ajustes' });

    expect(document.documentElement.dataset.finish).toBe('paper');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.lang).toBe('es');

    fireEvent.click(screen.getByRole('button', { name: 'Luminoso' }));
    await waitFor(() => {
      expect(document.documentElement.dataset.finish).toBe('fresh');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Oscuro' }));
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe('dark');
    });

    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    await waitFor(() => {
      expect(document.documentElement.lang).toBe('en');
    });

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByText('Visual finish')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Warm paper' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fresh' })).toBeInTheDocument();
  });

  it('clears sample data cleanly while preserving finish, theme, and language', async () => {
    const repo = createMemoryRepository(
      createSnapshotWithPrefs({
        tourCompleted: true,
        finish: 'fresh',
        theme: 'dark',
        locale: 'en',
      }),
    );
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Food/i });

    const settingsButtons = screen.getAllByRole('button', { name: 'Settings' });
    fireEvent.click(settingsButtons[0]!);

    const clearButton = await screen.findByRole('button', { name: 'Clear sample data' });
    fireEvent.click(clearButton);

    await waitFor(() => {
      expect(screen.getByText('Using personal local data')).toBeInTheDocument();
    });

    const saved = await repo.loadSnapshot();
    expect(saved.transactions).toHaveLength(0);
    expect(saved.accounts).toHaveLength(0);
    expect(saved.goals).toHaveLength(0);
    expect(saved.preferences.isSampleData).toBe(false);
    expect(saved.preferences.finish).toBe('fresh');
    expect(saved.preferences.theme).toBe('dark');
    expect(saved.preferences.locale).toBe('en');

    expect(document.documentElement.dataset.finish).toBe('fresh');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.lang).toBe('en');
  });

  it('blocks QuickEntryModal submit and shows an alert when no account matches the parsed currency', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });

    const quickEntryButtons = screen.getAllByRole('button', { name: /Registro rápido/i });
    fireEvent.click(quickEntryButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByLabelText('Describe el movimiento');
    fireEvent.change(input, { target: { value: '250 eur coffee' } });

    const alert = within(dialog).getByRole('alert');
    expect(alert).toHaveTextContent('EUR');

    const submitBtn = within(dialog).getByRole('button', { name: 'Registrar movimiento' });
    expect(submitBtn).toBeDisabled();
  });

  it('dismisses OnboardingTour and CalculatorModal when pressing Escape', async () => {
    const repo = createMemoryRepository(createSampleSnapshot());
    render(<App repository={repo} />);

    const tourDialog = await screen.findByRole('dialog');
    expect(within(tourDialog).getByText('Control diario en una pantalla')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const saved = await repo.loadSnapshot();
    expect(saved.preferences.tourCompleted).toBe(true);

    const foodTile = await screen.findByRole('button', { name: /Comida/i });
    fireEvent.click(foodTile);

    const calcDialog = await screen.findByRole('dialog');
    expect(within(calcDialog).getByRole('heading', { name: 'Comida' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('renders Net Worth with COP and USD estimated values in Accounts and opens/closes Reconcile and AddCurrency modals', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });

    const accountsButtons = screen.getAllByRole('button', { name: 'Cuentas' });
    fireEvent.click(accountsButtons[0]!);

    const netWorthSection = await screen.findByRole('region', { name: 'Patrimonio neto' });
    expect(netWorthSection).toHaveTextContent('~');
    expect(netWorthSection).toHaveTextContent('Activos');
    expect(netWorthSection).toHaveTextContent('Pasivos');

    const brokerRow = screen.getByText('Broker ETF').closest('li');
    expect(brokerRow).not.toBeNull();
    expect(within(brokerRow!).getByText('USD')).toBeInTheDocument();
    expect(within(brokerRow!).getByText(/~/)).toBeInTheDocument();

    const reconcileButtons = screen.getAllByRole('button', { name: 'Conciliar' });
    fireEvent.click(reconcileButtons[0]!);

    const reconcileDialog = await screen.findByRole('dialog');
    expect(within(reconcileDialog).getByRole('heading', { name: /Conciliar/i })).toBeInTheDocument();

    fireEvent.click(within(reconcileDialog).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Agregar moneda' }));
    const addCurrencyDialog = await screen.findByRole('dialog');
    expect(within(addCurrencyDialog).getByRole('heading', { name: 'Nueva moneda' })).toBeInTheDocument();

    fireEvent.click(within(addCurrencyDialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('renders Budget and Charts controls cleanly with zero raw category translation keys', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });

    const budgetButtons = screen.getAllByRole('button', { name: 'Presupuesto' });
    fireEvent.click(budgetButtons[0]!);

    expect(await screen.findByRole('heading', { name: 'Presupuesto mensual' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Límites por categoría' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Metas de ahorro' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Editar límite' }).length).toBeGreaterThan(0);
    expect(document.body.textContent ?? '').not.toMatch(/\b(?:cat|categories)\./);

    const chartsButtons = screen.getAllByRole('button', { name: 'Gráficos' });
    fireEvent.click(chartsButtons[0]!);

    expect(await screen.findByRole('heading', { name: 'Tendencia mensual' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Distribución del gasto' })).toBeInTheDocument();
    expect(screen.getByText('Tasa de ahorro')).toBeInTheDocument();
    expect(screen.getByText('Cobertura de emergencia')).toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toMatch(/\b(?:cat|categories)\./);
  });

  it('deletes a transaction from Calendar using two-step confirmation', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });

    const calendarButtons = screen.getAllByRole('button', { name: 'Calendario' });
    fireEvent.click(calendarButtons[0]!);

    const txTitle = await screen.findByText('Regalos de fin de año');
    const txRow = txTitle.closest('li');
    expect(txRow).not.toBeNull();

    fireEvent.click(within(txRow!).getByRole('button', { name: 'Eliminar' }));

    const confirmGroup = within(txRow!).getByRole('group', {
      name: 'Se eliminará este movimiento del historial.',
    });
    fireEvent.click(within(confirmGroup).getByRole('button', { name: 'Eliminar' }));

    await waitFor(() => {
      expect(screen.queryByText('Regalos de fin de año')).not.toBeInTheDocument();
    });

    const saved = await repo.loadSnapshot();
    expect(saved.transactions.some((tx) => tx.description === 'Regalos de fin de año')).toBe(false);
  });

  it('clears sample data via onboarding tour, then creates a COP account from AccountsView empty state', async () => {
    const repo = createMemoryRepository(createSampleSnapshot());
    render(<App repository={repo} />);

    const tourDialog = await screen.findByRole('dialog');
    fireEvent.click(within(tourDialog).getByRole('button', { name: 'Siguiente' }));
    fireEvent.click(within(tourDialog).getByRole('button', { name: 'Siguiente' }));
    fireEvent.click(within(tourDialog).getByRole('button', { name: 'Siguiente' }));
    fireEvent.click(within(tourDialog).getByRole('button', { name: 'Empezar en limpio' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const accountsButtons = screen.getAllByRole('button', { name: 'Cuentas' });
    fireEvent.click(accountsButtons[0]!);

    expect(await screen.findByText('No hay cuentas en este grupo.')).toBeInTheDocument();

    const addButtons = screen.getAllByRole('button', { name: 'Agregar cuenta' });
    fireEvent.click(addButtons[addButtons.length - 1]!);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Nueva cuenta' })).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText('Nombre de la cuenta'), {
      target: { value: 'Cuenta Principal COP' },
    });
    fireEvent.change(within(dialog).getByLabelText('Saldo inicial'), {
      target: { value: '1500000' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cuenta' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(await screen.findByText('Cuenta Principal COP')).toBeInTheDocument();
    const saved = await repo.loadSnapshot();
    expect(saved.accounts).toHaveLength(1);
    expect(saved.accounts[0]?.currency).toBe('COP');
    expect(saved.accounts[0]?.initialBalanceMinor).toBe(1500000);
  });

  it('records an internal transfer via TransferModal and verifies it persists in Calendar', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });

    const accountsButtons = screen.getAllByRole('button', { name: 'Cuentas' });
    fireEvent.click(accountsButtons[0]!);

    const transferBtn = await screen.findByRole('button', { name: 'Transferir' });
    fireEvent.click(transferBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Nueva transferencia' })).toBeInTheDocument();

    const amountInput = within(dialog).getByLabelText(/Importe de origen/i);
    fireEvent.change(amountInput, { target: { value: '300000' } });

    const noteInput = within(dialog).getByLabelText('Nota');
    fireEvent.change(noteInput, { target: { value: 'Traspaso ahorro prueba' } });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Registrar transferencia' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const saved = await repo.loadSnapshot();
    const transferTx = saved.transactions.find((tx) => tx.description === 'Traspaso ahorro prueba');
    expect(transferTx).toBeDefined();
    expect(transferTx?.kind).toBe('transfer');
    expect(transferTx?.amount.minorUnits).toBe(300000);

    const calendarButtons = screen.getAllByRole('button', { name: 'Calendario' });
    fireEvent.click(calendarButtons[0]!);

    expect(await screen.findByText('Traspaso ahorro prueba')).toBeInTheDocument();
  });

  it('adds a new savings goal from BudgetView via AddGoalModal', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });

    const budgetButtons = screen.getAllByRole('button', { name: 'Presupuesto' });
    fireEvent.click(budgetButtons[0]!);

    const addGoalBtn = await screen.findByRole('button', { name: 'Agregar meta' });
    fireEvent.click(addGoalBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Nueva meta de ahorro' })).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText('Nombre de la meta'), {
      target: { value: 'Reserva escolar' },
    });
    fireEvent.change(within(dialog).getByLabelText('Monto objetivo'), {
      target: { value: '5000000' },
    });
    fireEvent.change(within(dialog).getByLabelText('Ahorro actual'), {
      target: { value: '1000000' },
    });
    fireEvent.change(within(dialog).getByLabelText('Aporte mensual estimado'), {
      target: { value: '500000' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar meta' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(await screen.findByText('Reserva escolar')).toBeInTheDocument();
    const saved = await repo.loadSnapshot();
    const addedGoal = saved.goals.find((goal) => goal.name === 'Reserva escolar');
    expect(addedGoal).toBeDefined();
    expect(addedGoal?.targetMinor).toBe(5000000);
    expect(addedGoal?.currentMinor).toBe(1000000);
    expect(addedGoal?.monthlyContributionMinor).toBe(500000);
  });

  it('previews pasted CSV in ImportStatementModal, detects duplicates, and imports only new rows', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    const initialCount = (await repo.loadSnapshot()).transactions.length;
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });

    const settingsButtons = screen.getAllByRole('button', { name: 'Ajustes' });
    fireEvent.click(settingsButtons[0]!);

    const importBtn = await screen.findByRole('button', { name: 'Importar extracto' });
    fireEvent.click(importBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Importar extracto' })).toBeInTheDocument();

    const csvText = [
      'fecha,descripcion,importe',
      '2026-12-01,Arriendo apartamento,-2200000',
      '2026-12-18,Cafe esquina,-12000',
    ].join('\n');

    fireEvent.change(within(dialog).getByLabelText('O pega texto CSV directamente'), {
      target: { value: csvText },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Previsualizar' }));

    expect(await within(dialog).findByText('1 nuevos')).toBeInTheDocument();
    expect(within(dialog).getByText('1 duplicados')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Importar 1 movimientos' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const saved = await repo.loadSnapshot();
    expect(saved.transactions).toHaveLength(initialCount + 1);
    const imported = saved.transactions.find((tx) => tx.description === 'Cafe esquina');
    expect(imported).toBeDefined();
    expect(imported?.kind).toBe('expense');
    expect(imported?.amount.minorUnits).toBe(12000);
  });

  it('shows calm local-only cloud sync notice in SettingsView when Supabase env vars are absent', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });

    const settingsButtons = screen.getAllByRole('button', { name: 'Ajustes' });
    fireEvent.click(settingsButtons[0]!);

    expect(await screen.findByRole('heading', { name: 'Sincronización en la nube' })).toBeInTheDocument();
    expect(screen.getByText('Sincronización desactivada')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Este entorno funciona solo en local porque la conexión en la nube no está configurada.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Correo electrónico')).not.toBeInTheDocument();
  });

  it('edits and deletes an account from AccountsView with two-step confirmation', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });
    fireEvent.click(screen.getAllByRole('button', { name: 'Cuentas' })[0]!);

    const editCashBtn = await screen.findByRole('button', { name: 'Editar Efectivo' });
    fireEvent.click(editCashBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Editar cuenta' })).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Nombre de la cuenta'), {
      target: { value: 'Billetera diaria' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cuenta' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Billetera diaria')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Editar Billetera diaria' }));
    const deleteDialog = await screen.findByRole('dialog');
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Eliminar' }));
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Confirmar eliminación' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Billetera diaria')).not.toBeInTheDocument();
    const saved = await repo.loadSnapshot();
    expect(saved.accounts.some((acc) => acc.id === 'acc-cash')).toBe(false);
  });

  it('edits and deletes a savings goal from BudgetView', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });
    fireEvent.click(screen.getAllByRole('button', { name: 'Presupuesto' })[0]!);

    const editGoalBtn = await screen.findByRole('button', { name: 'Editar Viaje familiar' });
    fireEvent.click(editGoalBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Editar meta de ahorro' })).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Nombre de la meta'), {
      target: { value: 'Vacaciones 2027' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar meta' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Vacaciones 2027')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Editar Vacaciones 2027' }));
    const deleteDialog = await screen.findByRole('dialog');
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Eliminar' }));
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Confirmar eliminación' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Vacaciones 2027')).not.toBeInTheDocument();
    const saved = await repo.loadSnapshot();
    expect(saved.goals.some((goal) => goal.id === 'goal-trip')).toBe(false);
  });

  it('adds a debt and compares Avalanche vs Snowball in BudgetView', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });
    fireEvent.click(screen.getAllByRole('button', { name: 'Presupuesto' })[0]!);

    expect(await screen.findByRole('heading', { name: 'Planificador de deudas' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Avalancha' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bola de nieve' })).toBeInTheDocument();

    const extraInput = screen.getByLabelText(/Aporte extra mensual/i);
    fireEvent.change(extraInput, { target: { value: '300000' } });
    expect(screen.getByText('Intereses ahorrados con avalancha')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Agregar deuda' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Nombre de la deuda'), {
      target: { value: 'Préstamo moto' },
    });
    fireEvent.change(within(dialog).getByLabelText('Saldo actual'), {
      target: { value: '4000000' },
    });
    fireEvent.change(within(dialog).getByLabelText('Tasa anual nominal (%)'), {
      target: { value: '22' },
    });
    fireEvent.change(within(dialog).getByLabelText('Pago mínimo mensual'), {
      target: { value: '200000' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar deuda' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Préstamo moto')).toBeInTheDocument();
  });

  it('renders investment metrics in AccountsView and net worth history chart in ChartsView', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });
    fireEvent.click(screen.getAllByRole('button', { name: 'Cuentas' })[0]!);
    expect(await screen.findByRole('heading', { name: 'Inversiones y alto rendimiento' })).toBeInTheDocument();
    expect(screen.getByText('Aportes netos')).toBeInTheDocument();
    expect(screen.getByText('Rendimiento anual')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Gráficos' })[0]!);
    expect(await screen.findByRole('heading', { name: 'Evolución de patrimonio neto' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Evolución de patrimonio neto/i })).toBeInTheDocument();
  });

  it('restores focus to the triggering button when closing a modal with Escape', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });
    fireEvent.click(screen.getAllByRole('button', { name: 'Cuentas' })[0]!);

    const addAccountBtn = await screen.findByRole('button', { name: 'Agregar cuenta' });
    addAccountBtn.focus();
    fireEvent.click(addAccountBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(addAccountBtn).toHaveFocus();
  });

  it('adds a custom expense category from HomeView and logs an expense into it', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Gasto' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Nueva categoría' })).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText('Nombre de la categoría'), {
      target: { value: 'Mascotas' },
    });
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Salud' })[0]!);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar categoría' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const petsTile = await screen.findByRole('button', { name: /Mascotas/i });
    fireEvent.click(petsTile);

    const calcDialog = await screen.findByRole('dialog');
    expect(within(calcDialog).getByRole('heading', { name: 'Mascotas' })).toBeInTheDocument();
    fireEvent.click(within(calcDialog).getByRole('button', { name: '5' }));
    fireEvent.click(within(calcDialog).getByRole('button', { name: '0' }));
    fireEvent.click(within(calcDialog).getByRole('button', { name: '0' }));
    fireEvent.click(within(calcDialog).getByRole('button', { name: '0' }));
    fireEvent.click(within(calcDialog).getByRole('button', { name: '0' }));
    fireEvent.click(within(calcDialog).getByRole('button', { name: 'Guardar movimiento' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByRole('button', { name: /Mascotas/i })).toHaveTextContent('50.000');
  });

  it('edits and deletes a category in HomeView edit mode while keeping historical transactions', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    const initialTxCount = (await repo.loadSnapshot()).transactions.length;
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));

    fireEvent.click(screen.getByRole('button', { name: 'Editar Comida' }));
    const editDialog = await screen.findByRole('dialog');
    expect(within(editDialog).getByRole('heading', { name: 'Editar categoría' })).toBeInTheDocument();

    fireEvent.change(within(editDialog).getByLabelText('Nombre de la categoría'), {
      target: { value: 'Mercado y cafés' },
    });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Guardar categoría' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByRole('button', { name: 'Editar Mercado y cafés' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Editar Mercado y cafés' }));
    const deleteDialog = await screen.findByRole('dialog');
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Eliminar' }));
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Confirmar eliminación' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Editar Mercado y cafés' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Listo' }));
    const saved = await repo.loadSnapshot();
    expect(saved.categories.some((c) => c.id === 'food')).toBe(false);
    expect(saved.transactions).toHaveLength(initialTxCount);
  });

  it('creates a category with a pastel color and native emoji from the categorized picker', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Gasto' }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Nombre de la categoría'), {
      target: { value: 'Mascotas' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Emojis' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Familia' }));
    fireEvent.click(within(dialog).getByRole('button', { name: '🐶' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar categoría' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const petsTile = await screen.findByRole('button', { name: /Mascotas/i });
    expect(petsTile).toHaveTextContent('🐶');
    const saved = await repo.loadSnapshot();
    expect(saved.categories.find((c) => c.customName === 'Mascotas')?.iconKey).toBe('emoji:🐶');
  });

  it('assigns and removes a quick-preset account logo in AddAccountModal', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });
    fireEvent.click(screen.getAllByRole('button', { name: 'Cuentas' })[0]!);

    fireEvent.click(await screen.findByRole('button', { name: 'Editar Cuenta nómina' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'shield' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Guardar cuenta' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    let saved = await repo.loadSnapshot();
    expect(saved.accounts.find((a) => a.id === 'acc-bank-main')?.logo).toBe('preset:shield');

    fireEvent.click(screen.getByRole('button', { name: 'Editar Cuenta nómina' }));
    const reopenDialog = await screen.findByRole('dialog');
    fireEvent.click(within(reopenDialog).getByRole('button', { name: 'Quitar' }));
    fireEvent.click(within(reopenDialog).getByRole('button', { name: 'Guardar cuenta' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    saved = await repo.loadSnapshot();
    expect(saved.accounts.find((a) => a.id === 'acc-bank-main')?.logo).toBeUndefined();
  });

  it('shows the privacy policy link in SettingsView', async () => {
    const repo = createMemoryRepository(createSnapshotWithPrefs({ tourCompleted: true }));
    render(<App repository={repo} />);

    await screen.findByRole('button', { name: /Comida/i });
    fireEvent.click(screen.getAllByRole('button', { name: 'Ajustes' })[0]!);

    const privacyLink = await screen.findByRole('link', { name: 'Política de privacidad' });
    expect(privacyLink).toHaveAttribute('href', '/privacy.html');
  });

  it('requires two-step confirmation for cloud account deletion and guards unconfigured client', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    const unconfiguredResult = await deleteCloudAccount();
    expect(unconfiguredResult.ok).toBe(false);

    const onDeleteCloudAccount = vi.fn().mockResolvedValue({ ok: true as const });
    const snapshot = createSnapshotWithPrefs({ tourCompleted: true });
    render(
      <SettingsView
        snapshot={snapshot}
        outboxCount={0}
        onSavePreferences={vi.fn().mockResolvedValue(undefined)}
        onSaveRateTable={vi.fn().mockResolvedValue(undefined)}
        onClearSampleData={vi.fn().mockResolvedValue(undefined)}
        onRestoreSampleData={vi.fn().mockResolvedValue(undefined)}
        onRepeatTour={vi.fn()}
        onOpenImportStatement={vi.fn()}
        onExportJson={vi.fn()}
        onExportCsv={vi.fn()}
        onRestoreJson={vi.fn().mockResolvedValue({ ok: true as const })}
        cloudConfigured={true}
        cloudEmail="cuenta@ejemplo.test"
        onSignInCloud={vi.fn().mockResolvedValue({ ok: true as const })}
        onSignUpCloud={vi.fn().mockResolvedValue({ ok: true as const })}
        onSignOutCloud={vi.fn().mockResolvedValue(undefined)}
        onDeleteCloudAccount={onDeleteCloudAccount}
        onSyncNow={vi.fn().mockResolvedValue({ ok: true as const, message: 'OK' })}
        lastSyncedAt={null}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Eliminar cuenta en la nube' }));
    expect(onDeleteCloudAccount).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar eliminación' }));
    await waitFor(() => {
      expect(onDeleteCloudAccount).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Cuenta en la nube eliminada.')).toBeInTheDocument();
  });

  it('reads VITE_TURNSTILE_SITE_KEY safely and gates cloud auth with TurnstileWidget', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '   ');
    expect(getTurnstileSiteKey()).toBeNull();
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', ' 0x4AAAAAA_test_sitekey ');
    expect(getTurnstileSiteKey()).toBe('0x4AAAAAA_test_sitekey');

    let capturedCallback: ((token: string) => void) | null = null;
    const resetMock = vi.fn();
    const removeMock = vi.fn();
    window.turnstile = {
      render: vi.fn((_el, opts) => {
        capturedCallback = opts.callback;
        return 'widget-1';
      }),
      reset: resetMock,
      remove: removeMock,
    };

    try {
      const onSignInCloud = vi.fn().mockResolvedValue({ ok: true as const });
      const onSignUpCloud = vi.fn().mockResolvedValue({ ok: true as const });
      const snapshot = createSnapshotWithPrefs({ tourCompleted: true });
      const { unmount } = render(
        <SettingsView
          snapshot={snapshot}
          outboxCount={0}
          onSavePreferences={vi.fn().mockResolvedValue(undefined)}
          onSaveRateTable={vi.fn().mockResolvedValue(undefined)}
          onClearSampleData={vi.fn().mockResolvedValue(undefined)}
          onRestoreSampleData={vi.fn().mockResolvedValue(undefined)}
          onRepeatTour={vi.fn()}
          onOpenImportStatement={vi.fn()}
          onExportJson={vi.fn()}
          onExportCsv={vi.fn()}
          onRestoreJson={vi.fn().mockResolvedValue({ ok: true as const })}
          cloudConfigured={true}
          cloudEmail={null}
          onSignInCloud={onSignInCloud}
          onSignUpCloud={onSignUpCloud}
          onSignOutCloud={vi.fn().mockResolvedValue(undefined)}
          onSyncNow={vi.fn().mockResolvedValue({ ok: true as const, message: 'OK' })}
          lastSyncedAt={null}
          turnstileSiteKey="0x4AAAAAA_test_sitekey"
        />,
      );

      expect(screen.getByTestId('turnstile-widget')).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText('Correo electrónico'), {
        target: { value: 'cuenta@ejemplo.test' },
      });
      fireEvent.change(screen.getByLabelText('Contraseña'), {
        target: { value: 'clave-segura-123' },
      });

      fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
      expect(
        await screen.findByText('Completa la verificación de seguridad antes de continuar.'),
      ).toBeInTheDocument();
      expect(onSignInCloud).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }));
      expect(onSignUpCloud).not.toHaveBeenCalled();

      await waitFor(() => {
        expect(capturedCallback).not.toBeNull();
      });
      act(() => {
        capturedCallback!('tok-123');
      });

      fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
      await waitFor(() => {
        expect(onSignInCloud).toHaveBeenCalledWith(
          'cuenta@ejemplo.test',
          'clave-segura-123',
          'tok-123',
        );
        expect(resetMock).toHaveBeenCalledWith('widget-1');
      });

      unmount();
      expect(removeMock).toHaveBeenCalledWith('widget-1');
    } finally {
      delete window.turnstile;
    }
  });
});
