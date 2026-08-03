/*
 * Copyright (C) 2026 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {CommonModule} from '@angular/common';
import {TestBed} from '@angular/core/testing';
import {MatDividerModule} from '@angular/material/divider';
import {MatIconModule} from '@angular/material/icon';
import {MatMenuModule} from '@angular/material/menu';
import {MatToolbarModule} from '@angular/material/toolbar';
import {MatTooltipModule} from '@angular/material/tooltip';
import {ExternalTraceConnectionState} from '@app/shared/helpers/external_tp_connection';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {makeRealTimestamp} from '@common/time/testing/test_helpers';
import {CrossToolProtocol} from '@cross_tool/cross_tool_protocol';
import {ShareLinkBuilder} from './share_link_builder';

import {ToolbarComponent} from './toolbar_component';

describe('ToolbarComponent', () => {
  let dom: DOMTestHelper<ToolbarComponent>;
  let component: ToolbarComponent;

  beforeAll(() => {
    setupTestEnvironment();
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        CommonModule,
        MatIconModule,
        MatToolbarModule,
        MatTooltipModule,
        MatMenuModule,
        MatDividerModule,
        ToolbarComponent,
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ToolbarComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);

    dom.setComponentInput(
      'connectionState',
      ExternalTraceConnectionState.DISCONNECTED,
    );
    dom.setComponentInput('filename', 'test-filename');
    dom.setComponentInput('showDataLoadedElements', true);
    dom.setComponentInput('allTracesAreDumps', false);
    dom.setComponentInput('isDarkModeOn', false);
    dom.setComponentInput('shareLinkBuilder', new ShareLinkBuilder(undefined));
    const mockCtp = jasmine.createSpyObj('CrossToolProtocol', [
      'isAllowedTimestampSync',
      'getAllowTimestampSync',
    ]);
    mockCtp.isAllowedTimestampSync.and.returnValue(false);
    mockCtp.getAllowTimestampSync.and.returnValue(false);
    mockCtp.isConnected = false;
    dom.setComponentInput('crossToolProtocol', mockCtp);

    await dom.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('displays correct connection status when disconnected', () => {
    expect(component.connectionState()).toBe(
      ExternalTraceConnectionState.DISCONNECTED,
    );
  });

  it('displays correct elements based on input', () => {
    expect(dom.get('.app-title')).toBeTruthy();
    expect(dom.get('.shortcuts')).toBeTruthy();
  });

  it('emits dark mode toggle event', async () => {
    let emits = 0;
    component.toggleDarkMode.subscribe(() => {
      emits++;
    });
    await dom.findAndClick('.dark-mode');
    expect(emits).toBe(1);
  });

  it('emits user guide btn click event', async () => {
    let emits = 0;
    component.userGuideBtnClick.subscribe(() => {
      emits++;
    });
    await dom.findAndClick('.user-guide-btn');
    expect(emits).toBe(1);
  });

  describe('isEditingFilename', () => {
    it('updates ui on signal change without explicit markForCheck', async () => {
      component.isEditingFilename.set(true);
      await dom.whenStable();
      expect(dom.find('.edit-button')).toBeUndefined();
      expect(dom.find('.check-button')).toBeDefined();

      component.isEditingFilename.set(false);
      await dom.whenStable();
      expect(dom.find('.edit-button')).toBeDefined();
      expect(dom.find('.check-button')).toBeUndefined();
    });

    it('sets page title on valid filename submit', () => {
      const pageTitleSpy = spyOn((component as any)['pageTitle'], 'setTitle');
      component.filename.set('valid-filename');
      component.isEditingFilename.set(true);
      component.trySubmitFilename();
      expect(component.isEditingFilename()).toBeFalse();
      expect(pageTitleSpy).toHaveBeenCalledWith('Winscope | valid-filename');
    });

    it('does not set page title on invalid filename submit', () => {
      const pageTitleSpy = spyOn((component as any)['pageTitle'], 'setTitle');
      component.filename.set('invalid filename!');
      component.isEditingFilename.set(true);
      component.trySubmitFilename();
      expect(component.isEditingFilename()).toBeTrue();
      expect(pageTitleSpy).not.toHaveBeenCalled();
    });

    it('updates filename on input change', async () => {
      component.isEditingFilename.set(true);
      await dom.whenStable();

      await dom.findAndDispatchInput('.file-name-input-field', 'new-filename');
      expect(component.filename()).toBe('new-filename');
    });

    it('validates filename on enter key, escape key or focus out', async () => {
      const spy = spyOn(component, 'trySubmitFilename');
      component.isEditingFilename.set(true);
      await dom.whenStable();

      const inputField = dom.get('.file-name-input-field');
      await inputField.keydownEnter();
      expect(spy).toHaveBeenCalledTimes(1);

      await inputField.keydownEsc();
      expect(spy).toHaveBeenCalledTimes(2);

      await inputField.focusOut();
      expect(spy).toHaveBeenCalledTimes(3);
    });
  });

  describe('crossToolProtocol', () => {
    let mockCrossToolProtocol: jasmine.SpyObj<CrossToolProtocol>;

    beforeEach(async () => {
      mockCrossToolProtocol = jasmine.createSpyObj('CrossToolProtocol', [
        'isAllowedTimestampSync',
        'getAllowTimestampSync',
        'setAllowTimestampSync',
      ]);
      mockCrossToolProtocol.isAllowedTimestampSync.and.returnValue(true);
      mockCrossToolProtocol.getAllowTimestampSync.and.returnValue(false);
      dom.setComponentInput('crossToolProtocol', mockCrossToolProtocol);
      await dom.whenStable();
    });

    it('shows cross tool sync button if allowed', () => {
      expect(component.showCrossToolSyncButton).toBeTrue();
    });

    it('returns correct tooltip', () => {
      expect(component.crossToolSyncTooltip).toBe(
        'Cross Tool Sync OFF (Click to turn ON)',
      );
      mockCrossToolProtocol.getAllowTimestampSync.and.returnValue(true);
      expect(component.crossToolSyncTooltip).toBe(
        'Cross Tool Sync ON (Click to turn OFF)',
      );
    });

    it('returns correct button color', () => {
      expect(component.crossToolSyncButtonColor).toBe('accent');
      mockCrossToolProtocol.getAllowTimestampSync.and.returnValue(true);
      expect(component.crossToolSyncButtonColor).toBe('primary');
    });

    it('toggles cross tool sync status on click', () => {
      component.onCrossToolSyncButtonClick();
      expect(mockCrossToolProtocol.setAllowTimestampSync).toHaveBeenCalledWith(
        true,
      );

      mockCrossToolProtocol.getAllowTimestampSync.and.returnValue(true);
      component.onCrossToolSyncButtonClick();
      expect(mockCrossToolProtocol.setAllowTimestampSync).toHaveBeenCalledWith(
        false,
      );
    });
  });

  it('downloads traces on download button click', async () => {
    let emits = 0;
    component.downloadTracesButtonClick.subscribe(() => {
      emits++;
    });
    await dom.findAndClick('.save-button');
    expect(emits).toBe(1);
  });

  it('triggers clear traces on button click', async () => {
    let emits = 0;
    component.uploadNewButtonClick.subscribe(() => {
      emits++;
    });
    await dom.findAndClick('.upload-new');
    expect(emits).toBe(1);
  });

  describe('share button', () => {
    let mockShareLinkBuilder: jasmine.SpyObj<ShareLinkBuilder>;

    beforeEach(async () => {
      mockShareLinkBuilder = jasmine.createSpyObj('ShareLinkBuilder', [
        'canShareLink',
        'buildShareLink',
      ]);
      mockShareLinkBuilder.canShareLink.and.returnValue(false);
      dom.setComponentInput('shareLinkBuilder', mockShareLinkBuilder);
      await dom.whenStable();
    });

    it('is always shown', () => {
      expect(dom.find('.share-btn')).toBeDefined();
    });

    it('is disabled when sharing is not possible', () => {
      const shareButton = dom.get('.share-btn');
      shareButton.checkDisabled(true);
    });

    it('shows tooltip explaining why it is disabled', async () => {
      const shareButtonWrapper = dom.get('.share-btn-wrapper');
      await shareButtonWrapper.checkTooltip(
        'Share functionality is not available for the provided traces',
      );
    });

    describe('when sharing is possible', () => {
      beforeEach(async () => {
        mockShareLinkBuilder = jasmine.createSpyObj('ShareLinkBuilder', [
          'canShareLink',
          'buildShareLink',
        ]);
        mockShareLinkBuilder.canShareLink.and.returnValue(true);
        mockShareLinkBuilder.buildShareLink.and.returnValue('http://fake.link');
        dom.setComponentInput('shareLinkBuilder', mockShareLinkBuilder);
        dom.setComponentInput(
          'currentTimestamp',
          makeRealTimestamp(BigInt(12345)),
        );
        await dom.whenStable();
      });

      it('is enabled', () => {
        const shareButton = dom.get('.share-btn');
        shareButton.checkDisabled(false);
      });

      it('shows "Share" tooltip', async () => {
        const shareButton = dom.get('.share-btn');
        await shareButton.checkTooltip('Share');
      });

      it('generates correct share link and shows it in menu', async () => {
        mockShareLinkBuilder.buildShareLink.and.returnValue('http://fake.link');

        await dom.findAndClick('.share-btn');

        expect(mockShareLinkBuilder.buildShareLink).toHaveBeenCalled();

        const shareInputElement = dom.getInDocument('.share-link-field input');
        shareInputElement.checkValue('http://fake.link');

        const copyButton = dom.getInDocument('.share-link-container button');
        copyButton.checkDisabled(false);
      });

      it('disables copy button when no link is generated', async () => {
        const emptyMock = jasmine.createSpyObj('ShareLinkBuilder', [
          'canShareLink',
          'buildShareLink',
        ]);
        emptyMock.canShareLink.and.returnValue(true);
        emptyMock.buildShareLink.and.returnValue('');
        dom.setComponentInput('shareLinkBuilder', emptyMock);
        await dom.whenStable();

        await dom.findAndClick('.share-btn');

        const copyButton = dom.getInDocument('.share-link-container button');
        copyButton.checkDisabled(true);
      });
    });
  });
});
