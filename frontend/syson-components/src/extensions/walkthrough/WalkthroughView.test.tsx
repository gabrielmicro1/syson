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
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWalkthroughQuery } from './useWalkthrough';
import { GQLWalkthrough } from './useWalkthrough.types';
import { WalkthroughView } from './WalkthroughView';

const mocks = vi.hoisted(() => ({
  setSelection: vi.fn(),
  displayedRepresentationId: null as string | null,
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
  mocks.setSelection.mockImplementation((selection: Selection) => {
    if (selection.entries.length === 1 && selection.entries[0]?.id === 'diagram-2') {
      mocks.displayedRepresentationId = 'diagram-2';
    }
  });
});

afterEach(() => {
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
});
