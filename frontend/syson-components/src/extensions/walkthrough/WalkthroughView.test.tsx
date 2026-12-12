/*******************************************************************************
 * Copyright (c) 2026 micro1.
 * This program and the accompanying materials
 * are made available under the terms of the Eclipse Public License v2.0
 * which accompanies this distribution, and is available at
 * https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     micro1 - initial API and implementation
 *******************************************************************************/
import { MockedProvider, MockedResponse } from '@apollo/client/testing';
import { Selection } from '@eclipse-sirius/sirius-components-core';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GraphQLError } from 'graphql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWalkthroughQuery } from './useWalkthrough';
import { deleteWalkthroughMutation, uploadWalkthroughMutation } from './useWalkthroughMutations';
import { takeArrangeRequest } from './walkthroughArrangeRequests';
import { setDiagramReady } from './walkthroughReadyDiagrams';
import { setDiagramUnarranged } from './walkthroughUnarrangedDiagrams';
import { GQLWalkthrough } from './useWalkthrough.types';
import { WalkthroughView } from './WalkthroughView';

const mocks = vi.hoisted(() => ({
  setSelection: vi.fn(),
  displayedRepresentationId: null as string | null,
  displayDiagramOnSelection: true,
}));

vi.mock('@eclipse-sirius/sirius-components-core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@eclipse-sirius/sirius-components-core')>();
  return {
    ...actual,
    useSelection: () => ({ selection: { entries: [] }, setSelection: mocks.setSelection }),
    useMultiToast: () => ({ addErrorMessage: vi.fn(), addMessages: vi.fn() }),
    useWorkbench: () => ({
      displayedRepresentationMetadata: mocks.displayedRepresentationId
        ? {
            id: mocks.displayedRepresentationId,
            label: '',
            kind: '',
            iconURLs: [],
            description: { id: '' },
          }
        : null,
      getDisplayedRepresentationHandle: () => null,
      getWorkbenchPanelHandles: () => [],
    }),
  };
});

const editingContextId = 'editing-context-1';

const twoDiagramSteps: GQLWalkthrough = {
  title: 'Two diagrams',
  steps: [
    { title: 'Diagram A', text: 'A', representationId: 'diagram-a', selectedElementIds: [], notFound: [] },
    { title: 'Diagram B', text: 'B', representationId: 'diagram-b', selectedElementIds: [], notFound: [] },
  ],
};

const threeSteps: GQLWalkthrough = {
  title: 'Tour',
  steps: [
    {
      title: 'First step',
      text: 'Intro',
      representationId: null,
      selectedElementIds: [],
      notFound: [],
    },
    {
      title: 'Second step',
      text: 'The parts',
      representationId: 'diagram-2',
      selectedElementIds: ['element-a', 'element-b'],
      notFound: ['A::b'],
    },
    {
      title: 'Third step',
      text: 'The end',
      representationId: null,
      selectedElementIds: [],
      notFound: [],
    },
  ],
};

const walkthroughMock = (walkthrough: GQLWalkthrough | null): MockedResponse => ({
  request: { query: getWalkthroughQuery, variables: { editingContextId } },
  result: {
    data: {
      viewer: {
        __typename: 'Viewer',
        editingContext: {
          __typename: 'EditingContext',
          walkthrough: walkthrough
            ? {
                __typename: 'Walkthrough',
                ...walkthrough,
                steps: walkthrough.steps.map((step) => ({ __typename: 'WalkthroughStep', ...step })),
              }
            : null,
        },
      },
    },
  },
  maxUsageCount: Number.POSITIVE_INFINITY,
});

const failingWalkthroughMock = (): MockedResponse => ({
  request: { query: getWalkthroughQuery, variables: { editingContextId } },
  error: new Error('The server is not reachable'),
});

const graphQLErrorWalkthroughMock = (): MockedResponse => ({
  request: { query: getWalkthroughQuery, variables: { editingContextId } },
  result: {
    data: { viewer: { __typename: 'Viewer', editingContext: { __typename: 'EditingContext', walkthrough: null } } },
    errors: [new GraphQLError('INTERNAL_ERROR', { path: ['viewer', 'editingContext', 'walkthrough'] })],
  },
});

const deleteMock = (delay: number): MockedResponse => ({
  request: { query: deleteWalkthroughMutation },
  variableMatcher: () => true,
  result: { data: { deleteWalkthrough: { __typename: 'SuccessPayload' } } },
  delay,
});

const uploadMock = (delay: number): MockedResponse => ({
  request: { query: uploadWalkthroughMutation },
  variableMatcher: () => true,
  result: {
    data: {
      uploadWalkthrough: { __typename: 'UploadWalkthroughSuccessPayload', id: 'upload-1', notFound: [], warnings: [] },
    },
  },
  delay,
});

const loadedThenFailingMocks = (walkthrough: GQLWalkthrough): MockedResponse[] => [
  { ...walkthroughMock(walkthrough), maxUsageCount: 1 },
  { ...failingWalkthroughMock(), maxUsageCount: Number.POSITIVE_INFINITY },
];

const renderWithMocks = (responses: MockedResponse[]) =>
  render(
    <MockedProvider mocks={responses}>
      <WalkthroughView
        id="walkthrough"
        editingContextId={editingContextId}
        readOnly={false}
        initialConfiguration={null}
      />
    </MockedProvider>
  );

const renderView = (walkthrough: GQLWalkthrough | null, readOnly: boolean = false) =>
  render(
    <MockedProvider mocks={[walkthroughMock(walkthrough)]}>
      <WalkthroughView
        id="walkthrough"
        editingContextId={editingContextId}
        readOnly={readOnly}
        initialConfiguration={null}
      />
    </MockedProvider>
  );

const button = (name: string): HTMLButtonElement => screen.getByRole('button', { name }) as HTMLButtonElement;

beforeEach(() => {
  window.localStorage.clear();
  mocks.setSelection.mockReset();
  mocks.displayedRepresentationId = null;
  mocks.displayDiagramOnSelection = true;
  setDiagramReady('diagram-2', false);
  mocks.setSelection.mockImplementation((selection: Selection) => {
    if (mocks.displayDiagramOnSelection && selection.entries.length === 1 && selection.entries[0]?.id === 'diagram-2') {
      mocks.displayedRepresentationId = 'diagram-2';
    }
  });
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('WalkthroughView', () => {
  it('shows the empty state and the upload button when the project has no walkthrough', async () => {
    renderView(null);

    expect(await screen.findByText('This project has no walkthrough.')).toBeTruthy();
    expect(button('Upload walkthrough')).toBeTruthy();
  });

  it('does not show the upload button in read-only mode', async () => {
    renderView(null, true);

    expect(await screen.findByText('This project has no walkthrough.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Upload walkthrough' })).toBeNull();
  });

  it('does not show the walkthrough menu in read-only mode', async () => {
    renderView(threeSteps, true);

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Walkthrough actions' })).toBeNull();
  });

  it('moves through the steps with Back and Next', async () => {
    renderView(threeSteps);

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    expect(screen.getByText('First step')).toBeTruthy();
    expect(button('Back').disabled).toBe(true);

    fireEvent.click(button('Next'));
    expect(await screen.findByText('Step 2 of 3')).toBeTruthy();
    expect(button('Back').disabled).toBe(false);

    fireEvent.click(button('Next'));
    expect(await screen.findByText('Step 3 of 3')).toBeTruthy();
    expect(button('Next').disabled).toBe(true);
  });

  it('opens the diagram and then selects the elements of the step', async () => {
    renderView(threeSteps);

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    expect(mocks.setSelection).not.toHaveBeenCalled();

    fireEvent.click(button('Next'));
    act(() => setDiagramReady('diagram-2', true));

    await waitFor(() => {
      const calls = mocks.setSelection.mock.calls.map((call) => call[0] as Selection);
      const lastSelection = calls[calls.length - 1];
      expect(lastSelection?.entries.map((entry) => entry.id)).toEqual(['element-a', 'element-b']);
      expect(calls.some((selection) => selection.entries.some((entry) => entry.id === 'diagram-2'))).toBe(true);
    });
  });

  it('lists the names of the step that were not found in the model', async () => {
    renderView(threeSteps);

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    fireEvent.click(button('Next'));

    expect(await screen.findByText('Not found in the model:')).toBeTruthy();
    expect(screen.getByText('A::b')).toBeTruthy();
  });

  it('remembers the current step across remounts', async () => {
    const { unmount } = renderView(threeSteps);

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    fireEvent.click(button('Next'));
    expect(await screen.findByText('Step 2 of 3')).toBeTruthy();
    unmount();

    renderView(threeSteps);
    expect(await screen.findByText('Step 2 of 3')).toBeTruthy();
  });

  it('falls back to the first step when the stored step is out of range', async () => {
    window.localStorage.setItem(`syson.walkthrough.step.${editingContextId}`, '9');

    renderView(threeSteps);

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    expect(screen.getByText('First step')).toBeTruthy();
  });

  it('does not select the elements of a step the reader has already left', async () => {
    mocks.displayDiagramOnSelection = false;
    renderView(threeSteps);
    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();

    vi.useFakeTimers();
    fireEvent.click(button('Next'));
    fireEvent.click(button('Next'));
    act(() => {
      vi.advanceTimersByTime(6000);
    });

    expect(screen.getByText('Step 3 of 3')).toBeTruthy();
    const selections = mocks.setSelection.mock.calls.map((call) =>
      (call[0] as Selection).entries.map((entry) => entry.id)
    );
    expect(selections).toEqual([]);
  });

  it('shows an error state with Retry and no upload button when the walkthrough cannot be loaded', async () => {
    renderWithMocks([failingWalkthroughMock(), walkthroughMock(threeSteps)]);

    expect(await screen.findByText('The walkthrough could not be loaded.')).toBeTruthy();
    expect(screen.queryByText('This project has no walkthrough.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Upload walkthrough' })).toBeNull();

    fireEvent.click(button('Retry'));

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    expect(screen.queryByText('The walkthrough could not be loaded.')).toBeNull();
  });

  it('keeps showing the loaded walkthrough when a later fetch fails', async () => {
    renderWithMocks(loadedThenFailingMocks(threeSteps));

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    fireEvent.click(button('Next'));

    expect(await screen.findByText('Step 2 of 3')).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByText('Step 2 of 3')).toBeTruthy();
    expect(screen.queryByText('The walkthrough could not be loaded.')).toBeNull();
  });

  it('asks to arrange the diagram each time a step opens one, and only then', async () => {
    takeArrangeRequest('diagram-2');
    renderView(threeSteps);

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    fireEvent.click(button('Show'));
    // Let the refetch made by Show resolve before checking that it asked for nothing.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(takeArrangeRequest('diagram-2')).toBe(false);

    fireEvent.click(button('Next'));
    expect(await screen.findByText('Step 2 of 3')).toBeTruthy();
    await waitFor(() => expect(takeArrangeRequest('diagram-2')).toBe(true));

    fireEvent.click(button('Show'));
    await waitFor(() => expect(takeArrangeRequest('diagram-2')).toBe(true));
  });

  it('tells the reader of a read-only project that the diagram of the step is not arranged', async () => {
    const notice = 'This diagram has not been arranged. It cannot be arranged in a read-only project.';
    renderView(threeSteps, true);

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    fireEvent.click(button('Next'));
    expect(await screen.findByText('Step 2 of 3')).toBeTruthy();
    expect(screen.queryByText(notice)).toBeNull();

    act(() => setDiagramUnarranged('diagram-2', true));
    expect(screen.getByText(notice)).toBeTruthy();

    fireEvent.click(button('Next'));
    expect(await screen.findByText('Step 3 of 3')).toBeTruthy();
    expect(screen.queryByText(notice)).toBeNull();

    act(() => setDiagramUnarranged('diagram-2', false));
  });

  it('does not show the read-only notice on an editable project', async () => {
    renderView(threeSteps);

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    fireEvent.click(button('Next'));
    expect(await screen.findByText('Step 2 of 3')).toBeTruthy();
    act(() => setDiagramUnarranged('diagram-2', true));
    expect(screen.queryByText(/This diagram has not been arranged/)).toBeNull();
    act(() => setDiagramUnarranged('diagram-2', false));
  });

  it('keeps only the arrange request of the step being shown', async () => {
    renderView(twoDiagramSteps);

    expect(await screen.findByText('Step 1 of 2')).toBeTruthy();
    fireEvent.click(button('Show'));
    fireEvent.click(button('Next'));
    expect(await screen.findByText('Step 2 of 2')).toBeTruthy();

    await waitFor(() => expect(takeArrangeRequest('diagram-b')).toBe(true));
    expect(takeArrangeRequest('diagram-a')).toBe(false);
  });

  it('drops the outstanding arrange request when the panel unmounts', async () => {
    const { unmount } = renderView(twoDiagramSteps);

    expect(await screen.findByText('Step 1 of 2')).toBeTruthy();
    fireEvent.click(button('Show'));
    unmount();

    expect(takeArrangeRequest('diagram-a')).toBe(false);
  });

  it('shows a step from the walkthrough as refetched, not as last loaded', async () => {
    const renamed: GQLWalkthrough = {
      ...threeSteps,
      steps: threeSteps.steps.map((walkthroughStep, index) =>
        index === 2 ? { ...walkthroughStep, selectedElementIds: ['element-renamed'] } : walkthroughStep
      ),
    };
    renderWithMocks([{ ...walkthroughMock(threeSteps), maxUsageCount: 1 }, walkthroughMock(renamed)]);

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    mocks.displayDiagramOnSelection = false;
    fireEvent.click(button('Next'));
    fireEvent.click(button('Next'));
    expect(screen.getByText('Step 3 of 3')).toBeTruthy();

    await waitFor(() => {
      const calls = mocks.setSelection.mock.calls.map((call) =>
        (call[0] as Selection).entries.map((entry) => entry.id)
      );
      expect(calls).toEqual([['element-renamed']]);
    });
  });

  it('shows the step with the data in hand when the refetch fails', async () => {
    const withElement: GQLWalkthrough = {
      ...threeSteps,
      steps: threeSteps.steps.map((walkthroughStep, index) =>
        index === 2 ? { ...walkthroughStep, selectedElementIds: ['element-c'] } : walkthroughStep
      ),
    };
    renderWithMocks(loadedThenFailingMocks(withElement));

    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();
    mocks.displayDiagramOnSelection = false;
    fireEvent.click(button('Next'));
    fireEvent.click(button('Next'));

    await waitFor(() => {
      const calls = mocks.setSelection.mock.calls.map((call) =>
        (call[0] as Selection).entries.map((entry) => entry.id)
      );
      expect(calls).toEqual([['element-c']]);
    });
  });
  it('shows the title of the walkthrough above the step header', async () => {
    renderView(threeSteps);

    expect(await screen.findByText('Tour')).toBeTruthy();
    expect(screen.getByText('Step 1 of 3')).toBeTruthy();
    const title = screen.getByText('Tour');
    const header = screen.getByText('Step 1 of 3');
    expect(title.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the error state, not the empty state, when the query answers a GraphQL error for the walkthrough', async () => {
    renderWithMocks([graphQLErrorWalkthroughMock(), walkthroughMock(threeSteps)]);

    expect(await screen.findByText('The walkthrough could not be loaded.')).toBeTruthy();
    expect(screen.queryByText('This project has no walkthrough.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Upload walkthrough' })).toBeNull();
    expect(button('Retry')).toBeTruthy();
  });

  it('lists a name that is not found more than once without duplicate keys', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const duplicated: GQLWalkthrough = {
      title: 'Duplicates',
      steps: [
        { title: 'Only', text: 'Only', representationId: null, selectedElementIds: [], notFound: ['A::b', 'A::b'] },
      ],
    };
    renderView(duplicated);

    expect(await screen.findByText('Not found in the model:')).toBeTruthy();
    expect(screen.getAllByText('A::b')).toHaveLength(2);
    const keyWarnings = consoleError.mock.calls.filter((call) => String(call[0]).includes('same key'));
    consoleError.mockRestore();
    expect(keyWarnings).toEqual([]);
  });

  it('does not apply a step still waiting for its refetch once the walkthrough is removed', async () => {
    renderWithMocks([
      { ...walkthroughMock(threeSteps), maxUsageCount: 1 },
      { ...walkthroughMock(threeSteps), maxUsageCount: 1, delay: 100 },
      deleteMock(300),
      walkthroughMock(null),
    ]);
    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();

    fireEvent.click(button('Next'));
    fireEvent.click(button('Walkthrough actions'));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));

    expect(await screen.findByText('This project has no walkthrough.', {}, { timeout: 2000 })).toBeTruthy();
    expect(mocks.setSelection).not.toHaveBeenCalled();
    expect(takeArrangeRequest('diagram-2')).toBe(false);
  });

  it('does not apply a step still waiting for its refetch once a replacement is chosen', async () => {
    const replacement: GQLWalkthrough = { ...threeSteps, title: 'Replacement' };
    renderWithMocks([
      { ...walkthroughMock(threeSteps), maxUsageCount: 1 },
      { ...walkthroughMock(threeSteps), maxUsageCount: 1, delay: 100 },
      uploadMock(300),
      walkthroughMock(replacement),
    ]);
    expect(await screen.findByText('Step 1 of 3')).toBeTruthy();

    fireEvent.click(button('Next'));
    const file = new File(['{}'], 'walkthrough.json', { type: 'application/json' });
    // jsdom's File has no text().
    Object.defineProperty(file, 'text', { value: () => Promise.resolve('{}') });
    fireEvent.change(screen.getByTestId('walkthrough-file-input'), { target: { files: [file] } });

    expect(await screen.findByText('Replacement', {}, { timeout: 2000 })).toBeTruthy();
    expect(mocks.setSelection).not.toHaveBeenCalled();
    expect(takeArrangeRequest('diagram-2')).toBe(false);
  });
});
