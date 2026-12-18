// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App.js';
import { createMemoryRepository } from '../../storage/repository.js';
import { createSampleSnapshot } from '../../storage/seed.js';
import type { FinanceSnapshot } from '../../storage/types.js';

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
    cleanup();
  });

  it('opens the onboarding tour on first load and completes it', async () => {
    const repo = createMemoryRepository(createSampleSnapshot());
    render(<App repository={repo} />);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Control diario en una pantalla')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
    expect(within(dialog).getByText('Registro rápido en texto libre')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
    expect(within(dialog).getByText('Cuentas y patrimonio claros')).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
    expect(within(dialog).getByText('Todo permanece en tu dispositivo')).toBeInTheDocument();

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
});
