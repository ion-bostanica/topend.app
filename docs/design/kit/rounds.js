// One entry per design round, newest first: where its page is, and the states its switcher offers.
const ROUNDS = [
  {id: 'step3', name: 'Step 3: medication, supplements and care', src: 'step3/index.html', themed: true,
    note: 'Drawing with invented data. Every mark, form and sheet works; nothing is saved.',
    groups: [
      ['Today', [['today', 'The day in progress'], ['morning', 'Nothing marked yet'], ['routine', 'A routine opened, 2 of 3 done'], ['done', 'Everything marked'], ['earlier', 'An earlier day'], ['older', 'An older day, picked by date'], ['need', 'Log an as-needed use'], ['need-change', 'Change a logged use'], ['offline', 'No connection'], ['unsent', 'Not sent yet'], ['refused', 'A mark that was not accepted'], ['offline-old', 'Opened offline the next day'], ['offline-none', 'No connection, the list has expired'], ['nothing-due', 'Nothing due today'], ['empty', 'No plans yet'], ['loading', 'Loading'], ['failed', 'The day could not load']]],
      ['Plans and care', [['care', 'The list'], ['care-ended', 'Ended plans'], ['stop', 'Stop a plan'], ['remove', 'Remove a plan'], ['saved', 'Saved'], ['care-empty', 'No plans yet'], ['care-loading', 'Loading'], ['care-failed', 'The plans could not load'], ['care-offline', 'No connection']]],
      ['A plan', [['plan-new', 'New plan'], ['plan-days', 'Chosen weekdays'], ['plan-every', 'Every few days'], ['plan-course', 'A course with a dose step'], ['plan-need', 'As needed'], ['plan-change', 'Change from a day'], ['plan-errors', 'Fields that need attention'], ['plan-saving', 'Saving'], ['plan-failed', 'Could not save']]],
      ['A care routine', [['routine-new', 'New routine'], ['routine-change', 'Change a routine'], ['routine-errors', 'Fields that need attention']]],
      ['More and your data', [['more', 'More'], ['data', 'Your data in Settings'], ['erase', 'Erase medication and care'], ['erase-ask', 'The second question'], ['erased', 'Erased'], ['waiting', 'Erased, can be undone'], ['erase-now', 'Delete now'], ['undo-ask', 'Undo after something was added'], ['undo-ask-meals', 'Undo after meals were logged'], ['undone', 'Undone'], ['erase-stuck', 'An undo not finished yet'], ['copy-late', 'The backup copy is late'], ['again', 'Undo when TopEnd asks for body data']]],
    ]},
  {id: 'step2', name: 'Step 2 as built, 23 Dec 2026', src: 'step2/index.html', themed: true,
    note: 'The app’s own code on example data: Nutrition, Log a meal, Settings and onboarding as they run on topend.app. Today stands in the round of step 3; there is no Home any more. It replaces those screens of the approved prototype.',
    groups: [
      ['More', [['more', 'More'], ['account', 'Account sheet'], ['offline', 'No connection']]],
      ['Nutrition', [['nutrition', 'A day under its top end'], ['nutrition-high', 'Nearly full'], ['nutrition-over', 'Over the top end'], ['nutrition-fast', 'A fast day'], ['nutrition-empty', 'Nothing logged yet'], ['nutrition-unsent', 'A meal not sent yet'], ['nutrition-edit', 'Change a meal']]],
      ['Log a meal', [['log', 'Take a photo or type'], ['log-wait', 'The AI is reading'], ['log-check', 'Check the proposal'], ['log-cost', 'Working and cost'], ['log-saved', 'Added to today'], ['log-failed', 'The AI could not read it']]],
      ['Settings', [['targets', 'Settings'], ['targets-open', 'Settings, folds open'], ['erase', 'Erase your data']]],
      ['Onboarding', [['onboarding', 'Welcome'], ['onboarding-goal', 'Goal'], ['onboarding-body', 'Your body']]],
    ]},
  {id: 'prototype', name: 'Prototype, approved 13 Dec 2026', src: 'prototype/index.html', themed: false,
    note: 'The approved prototype as it was, unchanged. It has its own theme switch. The 3D body models are not in this copy, so the body screen shows its state without 3D.',
    groups: [['Screens', [['today', 'Today'], ['body', 'Body'], ['nutrition', 'Nutrition'], ['coach', 'Coach'], ['connections', 'Connections'], ['app-settings', 'Settings'], ['privacy', 'Privacy'], ['onboarding', 'Onboarding'], ['log-meal', 'Log a meal']]]]},
];
