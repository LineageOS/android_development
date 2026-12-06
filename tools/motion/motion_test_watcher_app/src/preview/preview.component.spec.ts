import { ComponentFixture, TestBed, fakeAsync, tick, flush } from '@angular/core/testing';
import { PreviewComponent } from './preview.component';
import { PreviewService } from '../service/preview.service';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { DomSanitizer } from '@angular/platform-browser';
import { SimpleChange } from '@angular/core';
import { DataSource } from '../model/golden';
import { TestResult } from '../model/enums';

describe('PreviewComponent', () => {
  let component: PreviewComponent;
  let fixture: ComponentFixture<PreviewComponent>;
  let previewServiceMock: jasmine.SpyObj<PreviewService>;
  let frameCountSubject: BehaviorSubject<Array<string | number> | null>;
  let seekRequestSubject: Subject<number>;

  beforeEach(async () => {
    frameCountSubject = new BehaviorSubject<Array<string | number> | null>(null);
    seekRequestSubject = new Subject<number>();

    previewServiceMock = jasmine.createSpyObj<PreviewService>('PreviewService', [
      'setCurrentFrameFromView'
    ]);
    (previewServiceMock as any).frameCount$ = frameCountSubject.asObservable();
    (previewServiceMock as any).seekRequest$ = seekRequestSubject.asObservable();

    await TestBed.configureTestingModule({
      imports: [PreviewComponent],
      providers: [
        { provide: PreviewService, useValue: previewServiceMock },
        {
          provide: DomSanitizer,
          useValue: {
            bypassSecurityTrustResourceUrl: (val: string) => val,
            sanitize: (ctx: any, val: string) => val,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PreviewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should have a default playback speed of 0.25', () => {
    expect(component.playbackSpeed).toBe(0.25);
  });

  it('should update videoUrl when selectedGolden changes', () => {
    const mockGolden = {
      id: 'test',
      videoUrl: 'http://test.com/video.mp4',
      actualUrl: '',
      expectedUrl: '',
      goldenRepoPath: '',
      label: 'test',
      result: TestResult.Passed,
      testClassName: 'testClass',
      testMethodName: 'testMethod',
      testTime: '',
      dataSource: DataSource.USER,
      expectedData: { frame_ids: [], features: [] },
      actualData: { frame_ids: [], features: [] },
    };

    component.ngOnChanges({
      selectedGolden: new SimpleChange(null, mockGolden, true)
    });

    expect(component.videoUrl).toBe('http://test.com/video.mp4' as any);
  });

  describe('Video Controls', () => {
    let videoElement: HTMLVideoElement;

    beforeEach(() => {
      // Manually set up mock data for video frames (times in ms)
      component.frames = ['before', 0, 100, 200, 300, 400, 500, 'after'];

      // We need to wait for the video element to be available in the DOM
      component.videoUrl = 'http://test.com/video.mp4' as any;
      fixture.detectChanges();

      videoElement = component.videoPlayer.nativeElement;

      // Mock video properties
      Object.defineProperty(videoElement, 'duration', { value: 0.5, writable: true });
      Object.defineProperty(videoElement, 'paused', { value: true, writable: true });
      Object.defineProperty(videoElement, 'currentTime', { value: 0, writable: true });
      Object.defineProperty(videoElement, 'playbackRate', { value: 1.0, writable: true });

      videoElement.play = jasmine.createSpy('play').and.callFake(() => {
        (videoElement as any).paused = false;
        component.onPlay();
        return Promise.resolve();
      });
      videoElement.pause = jasmine.createSpy('pause').and.callFake(() => {
        (videoElement as any).paused = true;
        component.onPause();
      });
    });

    it('should toggle play/pause and apply playback speed', () => {
      component.togglePlayPause();
      expect(videoElement.play).toHaveBeenCalled();
      expect(videoElement.playbackRate).toBe(0.25);
      expect(component.isPlaying).toBeTrue();

      component.togglePlayPause();
      expect(videoElement.pause).toHaveBeenCalled();
      expect(component.isPlaying).toBeFalse();
    });

    it('should go to start', () => {
      videoElement.currentTime = 0.3;
      component.goToStart();
      expect(videoElement.currentTime).toBe(0);
    });

    it('should go to end', () => {
      component.goToEnd();
      expect(videoElement.currentTime).toBe(0.5);
    });

    it('should step forward to the next numeric frame', () => {
      videoElement.currentTime = 0;
      component.calculateCurrentFrame();
      expect(component.currentFrame).toBe(1); // index of 0ms

      component.stepForward();
      expect(videoElement.currentTime).toBe(0.1);
      expect(component.currentFrame).toBe(2); // index of 100ms
      expect(previewServiceMock.setCurrentFrameFromView).toHaveBeenCalledWith(100);
    });

    it('should step backward to the previous numeric frame', () => {
      videoElement.currentTime = 0.2;
      component.calculateCurrentFrame();
      expect(component.currentFrame).toBe(3); // index of 200ms

      component.stepBackward();
      expect(videoElement.currentTime).toBe(0.1);
      expect(component.currentFrame).toBe(2); // index of 100ms
      expect(previewServiceMock.setCurrentFrameFromView).toHaveBeenCalledWith(100);
    });

    describe('Hold to Seek', () => {
      it('should start auto-stepping after 500ms delay', fakeAsync(() => {
        videoElement.currentTime = 0;
        component.calculateCurrentFrame();

        component.startHoldToSeek('forward');
        // Initial step happens immediately
        expect(videoElement.currentTime).toBe(0.1);
        expect(component.currentFrame).toBe(2);

        // Advance 500ms delay + 200ms initial interval = 700ms
        tick(700);
        expect(videoElement.currentTime).toBe(0.2);
        expect(component.currentFrame).toBe(3);

        // Advance 160ms (200 * 0.8)
        tick(160);
        expect(videoElement.currentTime).toBe(0.3);

        component.stopHoldToSeek();
        flush();
      }));

      it('should stop seeking on stopHoldToSeek', fakeAsync(() => {
        videoElement.currentTime = 0;
        component.calculateCurrentFrame();

        component.startHoldToSeek('forward');
        expect(videoElement.currentTime).toBe(0.1);

        tick(1000);
        const timeAfterLongHold = videoElement.currentTime;
        expect(timeAfterLongHold).toBeGreaterThan(0.1);

        component.stopHoldToSeek();
        const timeAtStop = videoElement.currentTime;

        tick(1000);
        expect(videoElement.currentTime).toBe(timeAtStop);
        flush();
      }));
    });

    it('should seek when requested via PreviewService', () => {
      seekRequestSubject.next(200);
      expect(videoElement.currentTime).toBe(0.2);
      expect(component.currentFrame).toBe(3);
    });
  });
});
