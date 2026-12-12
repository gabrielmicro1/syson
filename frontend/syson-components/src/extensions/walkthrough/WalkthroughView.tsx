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
import {
  useMultiToast,
  ViewAccordion,
  ViewAccordionContent,
  WorkbenchViewComponentProps,
  WorkbenchViewHandle,
} from '@eclipse-sirius/sirius-components-core';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Select, { SelectChangeEvent } from '@mui/material/Select';
import { Theme } from '@mui/material/styles';
import Typography from '@mui/material/Typography';
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { makeStyles } from 'tss-react/mui';
import { useShowStep } from './useShowStep';
import { useStepPosition } from './useStepPosition';
import { useWalkthrough } from './useWalkthrough';
import { useWalkthroughMutations } from './useWalkthroughMutations';
import { clearArrangeRequests, requestArrange } from './walkthroughArrangeRequests';
import { clearFitRequests } from './walkthroughFitRequests';
import { useDiagramUnarranged } from './walkthroughUnarrangedDiagrams';
import { WalkthroughStepText } from './WalkthroughStepText';
import { WalkthroughViewState } from './WalkthroughView.types';

const useWalkthroughViewStyles = makeStyles()((theme: Theme) => ({
  view: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(1),
    padding: theme.spacing(1),
    overflow: 'auto',
  },
  header: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing(1),
  },
  stepSelect: {
    flexGrow: 1,
    minWidth: 0,
  },
  notFound: {
    color: theme.palette.warning.main,
  },
  notArranged: {
    color: theme.palette.warning.main,
  },
  navigation: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  empty: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: theme.spacing(1),
  },
}));

export const WalkthroughView = forwardRef<WorkbenchViewHandle, WorkbenchViewComponentProps>(
  ({ id, editingContextId, readOnly }: WorkbenchViewComponentProps, ref: React.ForwardedRef<WorkbenchViewHandle>) => {
    const { classes } = useWalkthroughViewStyles();
    const [state, setState] = useState<WalkthroughViewState>({ menuAnchor: null, removeDialogOpen: false });
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    useImperativeHandle(ref, () => ({ id, getWorkbenchViewConfiguration: () => ({}), applySelection: null }), [id]);

    const { addErrorMessage } = useMultiToast();
    const { walkthrough, loading, error, refetch } = useWalkthrough(editingContextId);
    const {
      uploadWalkthrough,
      deleteWalkthrough,
      loading: mutationInFlight,
    } = useWalkthroughMutations(editingContextId);
    const steps = walkthrough?.steps ?? [];
    const [position, setPosition] = useStepPosition(editingContextId, steps.length);
    const { showStep, cancelStep } = useShowStep();
    const diagramNotArranged = useDiagramUnarranged(steps[position]?.representationId ?? null);
    const lastStepRequest = useRef<number>(0);

    useEffect(
      () => () => {
        // A refetch still running when the panel goes away must not show its step.
        lastStepRequest.current = -1;
        clearArrangeRequests();
        clearFitRequests();
      },
      []
    );

    /**
     * Cancels the step being shown, if any: a refetch still pending for it is ignored when it resolves, and its
     * arrange, selection and fit requests are dropped. Returns the number of the new step request.
     */
    const cancelPendingStep = (): number => {
      const stepRequest = lastStepRequest.current + 1;
      lastStepRequest.current = stepRequest;
      clearArrangeRequests();
      cancelStep();
      return stepRequest;
    };

    /**
     * Shows the step text at once, then applies the step's view and selection from the walkthrough as refetched, so
     * that a change of the model since the last fetch is taken into account; with the data in hand if the refetch
     * fails. A newer step request cancels an older one that is still waiting for its refetch.
     */
    const goToStep = (index: number) => {
      const step = steps[index];
      if (!step) {
        return;
      }
      setPosition(index);
      const stepRequest = cancelPendingStep();
      refetch().then((result) => {
        if (stepRequest !== lastStepRequest.current) {
          return;
        }
        const stepToShow = result.fetched ? result.walkthrough?.steps[index] ?? null : step;
        if (stepToShow) {
          if (stepToShow.representationId) {
            requestArrange(stepToShow.representationId);
          }
          showStep(stepToShow);
        }
      });
    };

    const openFileChooser = () => {
      setState((prevState) => ({ ...prevState, menuAnchor: null }));
      fileInputRef.current?.click();
    };

    const onFileChosen = async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) {
        return;
      }
      // A step of the walkthrough being replaced must not be applied once the new one has arrived.
      cancelPendingStep();
      let content: string;
      try {
        content = await file.text();
      } catch (error) {
        addErrorMessage(`The file ${file.name} could not be read.`);
        return;
      }
      if (await uploadWalkthrough(content)) {
        setPosition(0);
        refetch();
      }
    };

    const onRemove = async () => {
      setState((prevState) => ({ ...prevState, removeDialogOpen: false }));
      cancelPendingStep();
      if (await deleteWalkthrough()) {
        setPosition(0);
        refetch();
      }
    };

    const fileInput = (
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="walkthrough-file-input"
        onChange={onFileChosen}
      />
    );

    let contents: JSX.Element | null = null;
    if (error) {
      contents = (
        <div className={classes.empty}>
          <Typography variant="subtitle2">The walkthrough could not be loaded.</Typography>
          <Button variant="outlined" size="small" disabled={loading} onClick={refetch}>
            Retry
          </Button>
        </div>
      );
    } else if (!walkthrough && !loading) {
      contents = (
        <div className={classes.empty}>
          <Typography variant="subtitle2">This project has no walkthrough.</Typography>
          {readOnly ? null : (
            <Button variant="outlined" size="small" disabled={mutationInFlight} onClick={openFileChooser}>
              Upload walkthrough
            </Button>
          )}
        </div>
      );
    } else if (walkthrough) {
      const step = steps[position] ?? null;
      contents = (
        <>
          <Typography variant="subtitle1">{walkthrough.title}</Typography>
          <div className={classes.header}>
            {steps.length > 0 ? (
              <Typography variant="subtitle2" noWrap>
                {`Step ${position + 1} of ${steps.length}`}
              </Typography>
            ) : null}
            {steps.length > 0 ? (
              <Select
                className={classes.stepSelect}
                variant="standard"
                size="small"
                value={String(position)}
                onChange={(event: SelectChangeEvent<string>) => goToStep(Number(event.target.value))}
                inputProps={{ 'aria-label': 'Step' }}>
                {steps.map((walkthroughStep, index) => (
                  <MenuItem key={index} value={String(index)}>
                    {walkthroughStep.title}
                  </MenuItem>
                ))}
              </Select>
            ) : null}
            {readOnly ? null : (
              <IconButton
                size="small"
                aria-label="Walkthrough actions"
                onClick={(event) => {
                  const menuAnchor = event.currentTarget;
                  setState((prevState) => ({ ...prevState, menuAnchor }));
                }}>
                <MoreVertIcon fontSize="small" />
              </IconButton>
            )}
          </div>
          {step ? (
            <>
              <WalkthroughStepText text={step.text} />
              {readOnly && diagramNotArranged ? (
                <Typography variant="body2" className={classes.notArranged}>
                  This diagram has not been arranged. It cannot be arranged in a read-only project.
                </Typography>
              ) : null}
              {step.notFound.length > 0 ? (
                <div className={classes.notFound}>
                  <Typography variant="body2">Not found in the model:</Typography>
                  <ul>
                    {step.notFound.map((name, index) => (
                      <li key={`${index}-${name}`}>
                        <Typography variant="body2">{name}</Typography>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className={classes.navigation}>
                <Button size="small" disabled={position === 0} onClick={() => goToStep(position - 1)}>
                  Back
                </Button>
                <Button size="small" variant="outlined" onClick={() => goToStep(position)}>
                  Show
                </Button>
                <Button size="small" disabled={position >= steps.length - 1} onClick={() => goToStep(position + 1)}>
                  Next
                </Button>
              </div>
            </>
          ) : null}
          <Menu
            anchorEl={state.menuAnchor}
            open={state.menuAnchor !== null}
            onClose={() => setState((prevState) => ({ ...prevState, menuAnchor: null }))}>
            <MenuItem disabled={mutationInFlight} onClick={openFileChooser}>
              Replace
            </MenuItem>
            <MenuItem
              disabled={mutationInFlight}
              onClick={() => setState((prevState) => ({ ...prevState, menuAnchor: null, removeDialogOpen: true }))}>
              Remove
            </MenuItem>
          </Menu>
          <Dialog
            open={state.removeDialogOpen}
            onClose={() => setState((prevState) => ({ ...prevState, removeDialogOpen: false }))}>
            <DialogTitle>Remove walkthrough?</DialogTitle>
            <DialogActions>
              <Button onClick={() => setState((prevState) => ({ ...prevState, removeDialogOpen: false }))}>
                Cancel
              </Button>
              <Button color="error" disabled={mutationInFlight} onClick={onRemove}>
                Remove
              </Button>
            </DialogActions>
          </Dialog>
        </>
      );
    }

    return (
      <ViewAccordion id={id} title="Walkthrough">
        <ViewAccordionContent>
          <div className={classes.view}>
            {contents}
            {readOnly ? null : fileInput}
          </div>
        </ViewAccordionContent>
      </ViewAccordion>
    );
  }
);
