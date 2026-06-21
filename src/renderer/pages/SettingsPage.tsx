import React from 'react';
import { Typography, Card, Form, Select, Slider, Switch } from 'antd';

const SettingsPage: React.FC = () => {
  return (
    <div>
      <Typography.Title level={3}>设置</Typography.Title>
      <Card style={{ marginTop: 16 }}>
        <Form layout="vertical">
          <Form.Item label="默认输出格式">
            <Select defaultValue="png" options={[
              { value: 'png', label: 'PNG (静态)' },
              { value: 'gif', label: 'GIF (动画)' },
              { value: 'webp', label: 'WebP (支持动画)' },
              { value: 'apng', label: 'APNG (动画PNG)' },
            ]} />
          </Form.Item>
          <Form.Item label="JPEG 质量">
            <Slider defaultValue={85} min={10} max={100} marks={{ 50: '50', 85: '85', 100: '100' }} />
          </Form.Item>
          <Form.Item label="深色模式">
            <Switch defaultChecked />
          </Form.Item>
        </Form>
      </Card>
    </div>
  );
};

export default SettingsPage;
